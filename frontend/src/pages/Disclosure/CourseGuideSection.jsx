import { useTranslation } from 'react-i18next';
import { COURSE_GUIDE_EMAIL } from './data.js';

function GuideList({ heading, intro, items }) {
  return (
    <div className="rounded-control bg-inset px-4 py-3.5">
      <h3 className="text-ui font-semibold text-ink">{heading}</h3>
      <p className="mt-1 text-meta text-ink-3">{intro}</p>
      <ul className="mt-2.5 space-y-1.5">
        {items.map((it) => (
          <li key={it} className="flex gap-2.5 text-ui leading-[20px] text-ink-2">
            <span aria-hidden="true" className="mt-2 size-1 shrink-0 rounded-full bg-ink-3" />
            <span className="min-w-0">{it}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* 03 书院课程指南共建计划：两条线清单 + 参与方式面板（断点挂在外层 Section 容器上）。 */
export default function CourseGuideSection() {
  const { t } = useTranslation();
  const guide = t('disclosure.courseGuide.guide', { returnObjects: true, defaultValue: {} });
  const contest = t('disclosure.courseGuide.contest', { returnObjects: true, defaultValue: {} });
  const join = t('disclosure.courseGuide.join', { returnObjects: true, defaultValue: {} });

  return (
    <>
      <p className="max-w-[70ch] text-ui leading-[22px] text-ink-2">
        {t('disclosure.courseGuide.lead')}
      </p>

      <div className="mt-3.5 grid grid-cols-1 items-stretch gap-3 @[660px]:grid-cols-2 @[1080px]:grid-cols-3">
        <GuideList heading={guide.title} intro={guide.intro} items={guide.items ?? []} />
        <GuideList heading={contest.title} intro={contest.intro} items={contest.items ?? []} />

        <div className="rounded-control bg-inset px-4 py-3.5 @[660px]:col-span-2 @[1080px]:col-span-1 @[660px]:grid @[660px]:grid-cols-[7.5rem_1fr] @[660px]:gap-x-5 @[1080px]:block">
          <h3 className="text-ui font-semibold text-ink">{join.title}</h3>
          <div className="mt-2 space-y-1.5 text-ui leading-[22px] text-ink-2 @[660px]:mt-0 @[1080px]:mt-2">
            <p>{join.open}</p>
            <p>
              {join.submit}{' '}
              <a
                href={`mailto:${COURSE_GUIDE_EMAIL}`}
                className="font-medium text-ink underline decoration-ink-3 underline-offset-2 transition-colors hover:decoration-ink"
              >
                {COURSE_GUIDE_EMAIL}
              </a>
            </p>
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-meta text-ink-3">{join.attachLabel}</span>
              {(join.attach ?? []).map((it, i, list) => (
                <span key={it} className="whitespace-nowrap text-meta text-ink-2">
                  {i < list.length - 1 ? `${it}${join.attachSep}` : it}
                </span>
              ))}
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-meta text-ink-3">{join.rewardLabel}</span>
              <span className="text-ui font-medium tabular-nums text-ink">{join.reward}</span>
            </div>
            <p>{join.review}</p>
            <p>{join.welcome}</p>
          </div>
        </div>
      </div>

      <p className="mt-3 flex flex-wrap items-baseline gap-x-2 text-meta text-ink-3">
        <span className="font-medium text-ink-2">{t('disclosure.courseGuide.noteLabel')}</span>
        <span>{t('disclosure.courseGuide.note')}</span>
      </p>
    </>
  );
}
