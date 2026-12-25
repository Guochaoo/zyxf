// BoardUI settings-modal 风格的分组卡片与行原语，全部消费站内语义 token。

export function SettingsSectionLabel({ className = '', children }) {
  return (
    <p className={`w-full px-3 text-caption font-medium text-ink-2 ${className}`}>{children}</p>
  );
}

export function SettingsCard({ className = '', children }) {
  return (
    <div className={`flex w-full flex-col rounded-2xl bg-inset ps-3 ${className}`}>
      {children}
    </div>
  );
}

export function SettingsRow({ label, description, children, className = '' }) {
  return (
    <div
      className={`flex min-h-[52px] w-full items-center justify-between gap-4 border-b border-line py-2.5 pe-3 last:border-b-0 ${className}`}
    >
      <div className="flex min-w-0 flex-col">
        <p className="text-ui font-medium text-ink">{label}</p>
        {description && <p className="text-caption text-ink-3">{description}</p>}
      </div>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </div>
  );
}

export function SettingsValueField({ children, muted = false, className = '' }) {
  return (
    <div
      className={`flex h-8 min-w-0 max-w-[220px] items-center gap-1.5 rounded-control bg-field px-2.5 ${className}`}
    >
      <span className={`truncate text-caption ${muted ? 'text-ink-2' : 'text-ink'}`}>
        {children}
      </span>
    </div>
  );
}
