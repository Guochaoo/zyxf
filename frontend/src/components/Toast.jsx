// 轻提示 / 通知系统（借鉴 BoardUI Toast & Notification，默认锚定右下角 bottom-end）：
// 1) 命令式 API：根节点挂一次 <Toaster />，任意位置调用 toast.success/error/info/warning/update/dismiss；
// 2) 兼容声明式组件：默认导出 <Toast type message sub duration onClose /> 复用同一张 Notification 卡片。
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import './Toast.css';
import { TOAST_CLOSE_FALLBACK_MS } from '../constants/interaction.js';

const STATUS_ICON = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
  warning: AlertTriangle,
};

const STATUS_ALIAS = {
  information: 'info',
  success: 'success',
  error: 'error',
  warning: 'warning',
  info: 'info',
};

const DEFAULT_SUB_KEYS = {
  error: 'toast.error',
  success: 'toast.success',
  info: 'toast.info',
  warning: 'toast.warning',
};

function normalizeStatus(status) {
  return STATUS_ALIAS[status] || 'info';
}

/* -------------------------------------------------------------------- store */

let toasts = [];
let nextId = 1;
const listeners = new Set();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function show(title, options = {}) {
  const id = options.id ?? nextId++;
  const record = {
    ...options,
    id,
    title,
    status: normalizeStatus(options.status),
    dismissed: false,
  };
  const existing = toasts.findIndex((item) => item.id === id);
  toasts =
    existing >= 0
      ? toasts.map((item, idx) => (idx === existing ? record : item))
      : [...toasts, record];
  emit();
  return id;
}

function remove(id) {
  const record = toasts.find((item) => item.id === id);
  toasts = toasts.filter((item) => item.id !== id);
  emit();
  record?.onDismiss?.();
}

export function toast(title, options) {
  return show(title, options);
}

toast.success = (title, options) => show(title, { ...options, status: 'success' });
toast.error = (title, options) => show(title, { ...options, status: 'error' });
toast.info = (title, options) => show(title, { ...options, status: 'info' });
toast.warning = (title, options) => show(title, { ...options, status: 'warning' });

toast.update = (id, options = {}) => {
  const current = toasts.find((item) => item.id === id && !item.dismissed);
  if (!current) return;
  const { title = current.title, ...rest } = options;
  show(title, { ...current, ...rest, id });
};

toast.dismiss = (id) => {
  toasts = toasts.map((item) =>
    id === undefined || item.id === id ? { ...item, dismissed: true } : item
  );
  emit();
};

export function __resetToasts() {
  toasts = [];
  nextId = 1;
  emit();
}

/* ------------------------------------------------------------------- owner */

let owners = [];
const ownerListeners = new Set();

function subscribeOwners(listener) {
  ownerListeners.add(listener);
  return () => ownerListeners.delete(listener);
}

/* -------------------------------------------------------------------- card */

function ToastCard({
  status = 'info',
  title,
  description,
  icon,
  actions,
  duration = 5000,
  dismissible = true,
  paused = false,
  dismissed = false,
  closeLabel,
  standalone = false,
  onDismiss,
}) {
  const { t } = useTranslation();
  const kind = normalizeStatus(status);
  const Icon = icon || STATUS_ICON[kind];
  const [closing, setClosing] = useState(false);
  const isClosing = closing || dismissed;
  const closedRef = useRef(false);
  const remainingRef = useRef(Number.isFinite(duration) && duration > 0 ? duration : 0);
  const startedAtRef = useRef(0);

  const closeOnce = () => {
    if (closedRef.current) return;
    closedRef.current = true;
    onDismiss?.();
  };

  // 自动关闭倒计时（悬停/聚焦时暂停，移开后按剩余时间继续）
  useEffect(() => {
    if (isClosing || !Number.isFinite(duration) || duration <= 0) return undefined;
    if (paused) {
      if (startedAtRef.current) {
        remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAtRef.current));
        startedAtRef.current = 0;
      }
      return undefined;
    }
    startedAtRef.current = Date.now();
    const timer = setTimeout(() => setClosing(true), remainingRef.current);
    return () => clearTimeout(timer);
  }, [duration, isClosing, paused]);

  // animationend 兜底（禁用动画或 jsdom 场景下确保关闭回调必达且只触发一次）
  useEffect(() => {
    if (!isClosing) return undefined;
    const fallback = setTimeout(closeOnce, TOAST_CLOSE_FALLBACK_MS);
    return () => clearTimeout(fallback);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isClosing]);

  const showProgress = Number.isFinite(duration) && duration > 0;

  return (
    <div
      role="alert"
      className={`toast-card toast-card--${kind} ${standalone ? 'toast-card--standalone' : ''} ${
        isClosing ? 'toast-card--closing' : ''
      } ${paused ? 'toast-card--paused' : ''}`}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && isClosing) closeOnce();
      }}
    >
      <div className="toast-card__icon" aria-hidden>
        <Icon strokeWidth={2} aria-hidden />
      </div>
      <div className="toast-card__text">
        <p className="toast-card__message">{title}</p>
        <p className="toast-card__sub">{description ?? t(DEFAULT_SUB_KEYS[kind])}</p>
        {actions?.length > 0 && (
          <div className="toast-card__actions">
            {actions.map((action, idx) => (
              <button
                key={idx}
                type="button"
                className="toast-card__action"
                onClick={() => {
                  action.onClick?.();
                  setClosing(true);
                }}
              >
                {action.label}
              </button>
            ))}
          </div>
        )}
      </div>
      {dismissible && (
        <button
          type="button"
          aria-label={closeLabel ?? t('common.close')}
          className="toast-card__close"
          onClick={() => setClosing(true)}
        >
          <X aria-hidden />
        </button>
      )}
      {showProgress && (
        <div className="toast-card__progress" aria-hidden>
          <div
            className="toast-card__progress-bar"
            style={{ animationDuration: `${duration}ms` }}
          />
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ toaster */

export function Toaster({
  position = 'bottom-end',
  limit = 3,
  duration = 5000,
  'aria-label': ariaLabel = 'Notifications',
  closeLabel,
  className = '',
}) {
  const ownerId = useId();
  const items = useSyncExternalStore(subscribe, () => toasts, () => toasts);
  const isOwner = useSyncExternalStore(subscribeOwners, () => owners[0] === ownerId, () => false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    owners = [...owners, ownerId];
    ownerListeners.forEach((l) => l());
    return () => {
      owners = owners.filter((o) => o !== ownerId);
      ownerListeners.forEach((l) => l());
    };
  }, [ownerId]);

  useEffect(() => {
    if (!isOwner) return;
    const active = items.filter((item) => !item.dismissed);
    if (active.length > limit) {
      const overflow = new Set(active.slice(0, active.length - limit).map((i) => i.id));
      toasts = toasts.map((item) => (overflow.has(item.id) ? { ...item, dismissed: true } : item));
      emit();
    }
  }, [items, limit, isOwner]);

  const empty = items.length === 0;
  const [wasEmpty, setWasEmpty] = useState(empty);
  if (empty !== wasEmpty) {
    setWasEmpty(empty);
    if (empty) {
      setHovered(false);
      setFocused(false);
    }
  }

  if (!isOwner || empty) return null;

  return createPortal(
    <div
      role="region"
      aria-label={ariaLabel}
      aria-live="polite"
      aria-relevant="additions text"
      className={`toast-viewport toast-viewport--${position} ${className}`}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
    >
      {items.map((item) => {
        const timeout = item.duration ?? duration;
        return (
          <ToastCard
            key={`${item.id}:${timeout}`}
            status={item.status}
            title={item.title}
            description={item.description}
            icon={item.icon}
            actions={item.actions}
            duration={timeout}
            dismissible={item.dismissible ?? true}
            paused={hovered || focused}
            dismissed={item.dismissed}
            closeLabel={closeLabel}
            onDismiss={() => remove(item.id)}
          />
        );
      })}
    </div>,
    document.body
  );
}

/* ----------------------------------------------------- declarative wrapper */

export default function Toast({ type = 'info', message, sub, duration = 4000, onClose }) {
  const [hovered, setHovered] = useState(false);

  return createPortal(
    <div
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      <ToastCard
        status={type}
        title={message}
        description={sub}
        duration={duration}
        paused={hovered}
        standalone
        onDismiss={onClose}
      />
    </div>,
    document.body
  );
}
