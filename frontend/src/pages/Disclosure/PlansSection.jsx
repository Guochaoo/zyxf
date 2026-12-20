import { useTranslation } from 'react-i18next';

/* 02 资料编写计划：宽容器排四列表，窄容器（<540px）切换为两行式。 */
export default function PlansSection({ items }) {
  const { t } = useTranslation();
  return (
    <div className="@container">
      <div className="hidden rounded-control bg-field px-3 py-2 text-meta font-medium text-ink @[540px]:grid @[540px]:grid-cols-[1fr_7rem_5rem_7rem] @[540px]:gap-x-3">
        <span>{t('disclosure.plans.columns.item')}</span>
        <span>{t('disclosure.plans.columns.time')}</span>
        <span className="text-right">{t('disclosure.plans.columns.people')}</span>
        <span className="text-right">{t('disclosure.plans.columns.pay')}</span>
      </div>
      <ul className="mt-1.5">
        {items.map((it) => (
          <li
            key={it.title}
            className="grid grid-cols-[1fr_auto] items-baseline gap-x-3 gap-y-0.5 rounded-lg px-3 py-2 transition-colors hover:bg-hover @[540px]:grid-cols-[1fr_7rem_5rem_7rem] @[540px]:gap-y-0 @[540px]:py-1.5"
          >
            <span className="min-w-0 text-ui text-ink">{it.title}</span>
            <span className="col-start-1 row-start-2 text-meta tabular-nums text-ink-3 @[540px]:col-start-2 @[540px]:row-start-1 @[540px]:text-ui">
              {it.time}
            </span>
            <span className="col-start-2 row-start-2 text-right text-meta tabular-nums text-ink-3 @[540px]:col-start-3 @[540px]:row-start-1 @[540px]:text-ui">
              {it.people}
            </span>
            <span className="col-start-2 row-start-1 text-right text-ui font-medium tabular-nums text-ink @[540px]:col-start-4">
              {it.pay}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
