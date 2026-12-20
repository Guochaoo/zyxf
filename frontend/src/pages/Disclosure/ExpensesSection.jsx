import { useTranslation } from 'react-i18next';
import { BUDGET_CENTS, spentCents } from './data.js';
import { money, monthLong, monthShort } from './format.js';

/* 04 本网站经费支出：顶部横向小结带 + 四列月度账目表。 */
export default function ExpensesSection({ rows, texts, locale }) {
  const { t } = useTranslation();
  const spent = spentCents(rows);
  const hasBudget = Number.isFinite(BUDGET_CENTS) && BUDGET_CENTS > 0;
  const pct = hasBudget ? Math.round((spent / BUDGET_CENTS) * 100) : null;

  return (
    <div className="@container">
      <dl className="grid grid-cols-1 gap-y-1.5 rounded-control bg-inset px-4 py-3 @[420px]:grid-cols-3 @[420px]:gap-x-6 @[420px]:gap-y-0">
        {[
          { key: 'budget', value: hasBudget ? BUDGET_CENTS : null },
          { key: 'spent', value: spent },
          { key: 'remaining', value: hasBudget ? BUDGET_CENTS - spent : null },
        ].map((m) => (
          <div key={m.key} className="flex items-baseline justify-between gap-3">
            <dt className="text-meta text-ink-3">{t(`disclosure.expenses.${m.key}`)}</dt>
            <dd
              className={`whitespace-nowrap text-[15px] font-semibold tabular-nums ${
                m.value === null ? 'text-ink-3' : 'text-ink'
              }`}
            >
              {m.value === null ? '-' : money(m.value, locale)}
            </dd>
          </div>
        ))}
      </dl>
      {hasBudget ? (
        <>
          <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-field">
            <div className="h-full rounded-full bg-ink" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-meta tabular-nums text-ink-3">
            {t('disclosure.expenses.usage', { pct })}
          </p>
        </>
      ) : (
        <p className="mt-2 text-meta text-ink-3">{t('disclosure.expenses.noBudget')}</p>
      )}

      <div className="mt-3.5 overflow-hidden rounded-control">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="rb-table-heading bg-field text-meta font-medium">
              <th scope="col" className="px-2 py-2 font-medium sm:px-3">
                {t('disclosure.expenses.columns.date')}
              </th>
              <th scope="col" className="px-2 py-2 font-medium sm:px-3">
                {t('disclosure.expenses.columns.item')}
              </th>
              <th scope="col" className="hidden px-2 py-2 font-medium sm:table-cell sm:px-3">
                {t('disclosure.expenses.columns.category')}
              </th>
              <th scope="col" className="px-2 py-2 text-right font-medium sm:px-3">
                {t('disclosure.expenses.columns.amount')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const text = texts[i] ?? {};
              return (
                <tr key={r.id} className="transition-colors hover:bg-hover">
                  <td className="whitespace-nowrap px-2 py-2 text-meta tabular-nums text-ink-3 sm:px-3">
                    <span className="sm:hidden">{monthShort(r.month, locale)}</span>
                    <span className="hidden sm:inline">{monthLong(r.month, locale)}</span>
                  </td>
                  <td className="px-2 py-2 text-ui text-ink sm:px-3">{text.item}</td>
                  <td className="hidden px-2 py-2 sm:table-cell sm:px-3">
                    <span className="whitespace-nowrap rounded-md bg-field px-2 py-0.5 text-caption text-ink-2">
                      {text.category}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-right text-ui font-medium tabular-nums text-ink sm:px-3">
                    {money(r.cents, locale)}
                  </td>
                </tr>
              );
            })}
            <tr className="bg-field">
              <td colSpan={4} className="px-2 py-2 sm:px-3">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-meta font-medium text-ink">
                    {t('disclosure.expenses.total', { n: rows.length })}
                  </span>
                  <span className="text-ui font-semibold tabular-nums text-ink">
                    {money(spent, locale)}
                  </span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
