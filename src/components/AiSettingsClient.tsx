'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '@/lib/api-client';
import { AI_PROVIDERS, getAiProvider, type AiProviderId } from '@/lib/ai-providers';

interface SettingsView {
  configured: boolean;
  mode: 'user' | 'server' | 'mock';
  provider: AiProviderId | null;
  providerLabel: string | null;
  baseUrl: string | null;
  model: string | null;
  maskedKey: string | null;
  updatedAt: string | null;
}

const TEST_REASON_TEXT: Record<string, string> = {
  timeout: '请求超时（8 秒），请检查网络或服务商状态。',
  upstream_error: '服务商返回错误，请检查 API Key、模型名称与账户余额。',
  invalid_output: '服务商返回内容异常，可能是模型或接口不兼容。',
};

export default function AiSettingsClient() {
  const [settings, setSettings] = useState<SettingsView | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [provider, setProvider] = useState<AiProviderId>('deepseek');
  const [model, setModel] = useState('deepseek-chat');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [notice, setNotice] = useState('');

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch<{ data: SettingsView }>('/api/ai/settings');
        if (cancelled) return;
        setSettings(res.data);
        if (res.data.configured && res.data.provider) {
          setProvider(res.data.provider);
          setModel(res.data.model ?? '');
          setBaseUrl(res.data.baseUrl ?? '');
        }
      } catch (err) {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : '加载设置失败，请刷新重试');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const preset = getAiProvider(provider);

  function selectProvider(next: AiProviderId) {
    if (next === provider) return;
    setProvider(next);
    setSaveError('');
    setNotice('');
    setTestResult(null);
    const nextPreset = getAiProvider(next);
    if (next === 'custom') {
      setBaseUrl('');
      setModel('');
    } else if (nextPreset) {
      setBaseUrl('');
      setModel(nextPreset.defaultModel);
    }
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError('');
    setNotice('');
    setTestResult(null);

    if (!settings?.configured && !apiKey.trim()) {
      setSaveError('请输入 API Key');
      return;
    }
    if (provider === 'custom' && !baseUrl.trim()) {
      setSaveError('请填写自定义服务的 Base URL');
      return;
    }
    if (!model.trim()) {
      setSaveError('请填写模型名称');
      return;
    }

    setSaving(true);
    try {
      const body: Record<string, unknown> = { provider, model: model.trim() };
      if (apiKey.trim()) body.apiKey = apiKey.trim();
      if (provider === 'custom') body.baseUrl = baseUrl.trim();
      const res = await apiFetch<{ data: SettingsView }>('/api/ai/settings', { method: 'PUT', body });
      setSettings(res.data);
      setApiKey('');
      setShowKey(false);
      setConfirmClear(false);
      setNotice(
        `已保存并启用：${res.data.providerLabel ?? ''} · ${res.data.model ?? ''}。现在 AI 快记和 AI 账单分析会使用你的模型。`,
      );
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : '保存失败，请重试');
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await apiFetch<{ ok: boolean; latencyMs?: number; reason?: string }>('/api/ai/settings/test', {
        method: 'POST',
      });
      if (res.ok) {
        setTestResult({
          ok: true,
          text: `连接成功，模型 ${settings?.model ?? ''} 响应正常（${res.latencyMs ?? 0} ms）。`,
        });
      } else {
        setTestResult({
          ok: false,
          text: TEST_REASON_TEXT[res.reason ?? ''] ?? '连接失败，请检查 Key、模型名或网络后重试。',
        });
      }
    } catch (err) {
      setTestResult({ ok: false, text: err instanceof Error ? err.message : '测试失败，请稍后重试' });
    } finally {
      setTesting(false);
    }
  }

  async function handleClear() {
    setClearing(true);
    setSaveError('');
    setNotice('');
    setTestResult(null);
    try {
      const res = await apiFetch<{ data: SettingsView }>('/api/ai/settings', { method: 'DELETE' });
      setSettings(res.data);
      setApiKey('');
      setShowKey(false);
      setConfirmClear(false);
      setNotice('已清除你的 API Key，AI 功能将按服务器默认配置或本地规则模式运行。');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : '清除失败，请重试');
    } finally {
      setClearing(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-5">
        <header>
          <p className="text-xs text-muted">我的账本</p>
          <h1 className="mt-1 text-2xl font-medium tracking-tight">设置</h1>
        </header>
        <p className="card px-5 py-10 text-center text-sm text-muted">设置加载中…</p>
      </div>
    );
  }

  if (loadError || !settings) {
    return (
      <div className="space-y-5">
        <header>
          <p className="text-xs text-muted">我的账本</p>
          <h1 className="mt-1 text-2xl font-medium tracking-tight">设置</h1>
        </header>
        <p role="alert" className="card px-5 py-10 text-center text-sm text-danger">
          {loadError || '设置加载失败，请刷新重试'}
        </p>
      </div>
    );
  }

  const modeInfo =
    settings.mode === 'user'
      ? {
          badge: '已接入我的大模型',
          badgeCls: 'bg-brand-soft text-brand',
          desc: `当前使用你保存的 Key：${settings.providerLabel ?? ''} · ${settings.model ?? ''}，Key ${settings.maskedKey ?? ''}（仅显示末 4 位）。AI 快记与 AI 账单分析都会优先走你的模型。`,
        }
      : settings.mode === 'server'
        ? {
            badge: '使用服务器默认模型',
            badgeCls: 'bg-subtle text-ink',
            desc: '你还没有保存自己的 Key，当前使用服务器环境变量配置。保存自己的 Key 后会优先使用你的模型。',
          }
        : {
            badge: '本地规则模式',
            badgeCls: 'bg-subtle text-muted',
            desc: '还没有可用的 API Key；保存后 AI 快记与 AI 账单分析会自动改用你的大模型。',
          };

  const maskedPlaceholder = settings.configured
    ? `已保存 ${settings.maskedKey ?? ''}，留空表示不修改`
    : '粘贴你的 API Key（如 sk-...）';

  return (
    <div className="space-y-5">
      <header>
        <p className="text-xs text-muted">我的账本</p>
        <h1 className="mt-1 text-2xl font-medium tracking-tight">设置</h1>
        <p className="mt-1 text-sm text-muted">接入你自己的大模型 API Key，AI 快记与账单分析就会用你的模型生成结果。</p>
      </header>

      <section className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-medium">AI 大模型</h2>
            <p className="mt-1 text-xs text-muted">支持 DeepSeek、通义千问、智谱 GLM、Kimi，以及任意 OpenAI 兼容服务。</p>
          </div>
          <span className={`rounded-pill px-2.5 py-1 text-[11px] font-medium ${modeInfo.badgeCls}`}>
            {modeInfo.badge}
          </span>
        </div>
        <div className="mt-4 rounded-xl bg-subtle px-3.5 py-3 text-xs leading-5 text-muted">
          <p className="font-medium text-ink">当前状态</p>
          <p className="mt-1">{modeInfo.desc}</p>
          {settings.updatedAt && (
            <p className="mt-1">
              最近更新：{new Date(settings.updatedAt).toLocaleString('zh-CN', { hour12: false })}
            </p>
          )}
        </div>
      </section>

      <form onSubmit={handleSave} className="card p-4 sm:p-5" noValidate>
        <h2 className="text-base font-medium">接入我的 API Key</h2>

        <div className="mt-4">
          <span className="label">服务商</span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {AI_PROVIDERS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={provider === item.id}
                onClick={() => selectProvider(item.id)}
                className={`rounded-xl border px-3 py-2.5 text-left text-sm transition-colors ${
                  provider === item.id
                    ? 'border-brand bg-brand-soft font-medium text-brand'
                    : 'border-line text-ink hover:border-brand/40 hover:bg-subtle'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {provider === 'custom' && (
          <div className="mt-4">
            <label htmlFor="ai-base-url" className="label">
              Base URL（OpenAI 兼容接口地址）
            </label>
            <input
              id="ai-base-url"
              value={baseUrl}
              onChange={(event) => {
                setBaseUrl(event.target.value);
                setSaveError('');
              }}
              className="input"
              placeholder="https://api.example.com/v1"
              autoComplete="off"
              spellCheck={false}
            />
            <p className="mt-1 text-xs text-muted">
              实际请求地址为 <span className="break-all">{baseUrl.trim().replace(/\/+$/, '') || 'https://...'}/chat/completions</span>
              ；正式环境仅支持 https，本地调试可用 http://localhost 或 127.0.0.1。
            </p>
          </div>
        )}

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="ai-model" className="label">
              模型名称
            </label>
            <input
              id="ai-model"
              list="ai-model-options"
              value={model}
              onChange={(event) => {
                setModel(event.target.value);
                setSaveError('');
              }}
              className="input"
              placeholder="如 deepseek-chat"
              autoComplete="off"
              spellCheck={false}
            />
            <datalist id="ai-model-options">
              {(preset?.models ?? []).map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>
          <div>
            <label htmlFor="ai-api-key" className="label">
              API Key
            </label>
            <div className="relative">
              <input
                id="ai-api-key"
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(event) => {
                  setApiKey(event.target.value);
                  setSaveError('');
                }}
                className="input pr-16"
                placeholder={maskedPlaceholder}
                autoComplete="off"
                spellCheck={false}
              />
              <button
                type="button"
                onClick={() => setShowKey((value) => !value)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-pill px-2 py-1 text-[11px] text-muted transition-colors hover:text-ink"
              >
                {showKey ? '隐藏' : '显示'}
              </button>
            </div>
            <p className="mt-1 text-xs text-muted">
              {settings.configured ? 'Key 已保存；不修改时留空即可。' : '填写后至少 8 位，不能包含空格。'}
            </p>
          </div>
        </div>

        {saveError && (
          <p role="alert" className="mt-4 rounded-xl bg-[#FBEAE8] px-3.5 py-2.5 text-sm text-danger">
            {saveError}
          </p>
        )}
        {notice && (
          <p role="status" className="mt-4 rounded-xl bg-brand-soft px-3.5 py-2.5 text-sm text-brand">
            {notice}
          </p>
        )}
        {testResult && (
          <p
            role="status"
            className={`mt-3 rounded-xl px-3.5 py-2.5 text-sm ${
              testResult.ok ? 'bg-brand-soft text-brand' : 'bg-[#FBEAE8] text-danger'
            }`}
          >
            {testResult.text}
          </p>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-2">
          <button type="submit" disabled={saving} className="btn-primary px-5 py-2.5">
            {saving ? '保存中…' : settings.configured ? '保存修改' : '保存并启用'}
          </button>
          <button
            type="button"
            onClick={() => void handleTest()}
            disabled={!settings.configured || testing}
            className="btn-ghost px-4 py-2.5"
          >
            {testing ? '测试中…' : '测试连接'}
          </button>
          {settings.configured && !confirmClear && (
            <button
              type="button"
              onClick={() => {
                setConfirmClear(true);
                setNotice('');
                setTestResult(null);
              }}
              className="ml-auto text-xs text-muted transition-colors hover:text-danger"
            >
              清除我的 Key
            </button>
          )}
          {settings.configured && confirmClear && (
            <span className="ml-auto flex items-center gap-2 text-xs text-muted">
              确认清除？
              <button
                type="button"
                onClick={() => void handleClear()}
                disabled={clearing}
                className="btn-danger px-3 py-1.5 text-xs"
              >
                {clearing ? '清除中…' : '确认清除'}
              </button>
              <button type="button" onClick={() => setConfirmClear(false)} className="btn-ghost px-3 py-1.5 text-xs">
                取消
              </button>
            </span>
          )}
        </div>

        <p className="mt-4 text-xs leading-5 text-muted">
          安全说明：Key 仅以 AES-256-GCM 加密形式保存在服务端数据库，接口与页面只回显末 4 位；不会写入前端代码、仓库或日志。清除后立即恢复为服务器默认配置 / 本地规则模式。
        </p>
      </form>
    </div>
  );
}
