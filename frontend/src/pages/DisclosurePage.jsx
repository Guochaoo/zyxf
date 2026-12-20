import { useTranslation } from 'react-i18next';
import PageTitle from '../components/PageTitle.jsx';
import { EXPENSE_BASE, LECTURE_BASE, UPDATED_AT } from './Disclosure/data.js';
import { intlLocale, updatedAt } from './Disclosure/format.js';
import { Section } from './Disclosure/primitives.jsx';
import LecturesSection from './Disclosure/LecturesSection.jsx';
import PlansSection from './Disclosure/PlansSection.jsx';
import CourseGuideSection from './Disclosure/CourseGuideSection.jsx';
import ExpensesSection from './Disclosure/ExpensesSection.jsx';

/* 公示栏（/disclosure）：按内容宽度分列（6 / 6 | 7 / 5），同行等高。
   各节实现见 ./Disclosure/*Section.jsx。 */
export default function DisclosurePage() {
  const { t, i18n } = useTranslation();
  const locale = intlLocale(i18n.language);

  // #75：数组字段勿留空串，否则 i18next returnObjects 会把它换成 truthy 的 defaultValue []。
  const lectureTexts = t('disclosure.lectures.items', { returnObjects: true, defaultValue: [] });
  const planTexts = t('disclosure.plans.items', { returnObjects: true, defaultValue: [] });
  const expenseTexts = t('disclosure.expenses.items', { returnObjects: true, defaultValue: [] });

  return (
    <>
      <PageTitle title={t('disclosure.title')} />

      <section className="w-full">
        <div className="mt-4 grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
          <Section
            id="lectures"
            index="01"
            className="lg:col-span-6"
            title={t('disclosure.sections.lectures.title')}
            meta={t('disclosure.updated', { time: updatedAt(UPDATED_AT.lectures, locale) })}
          >
            <LecturesSection items={LECTURE_BASE} texts={lectureTexts} locale={locale} />
          </Section>

          <Section
            id="plans"
            index="02"
            className="@container lg:col-span-6"
            title={t('disclosure.sections.plans.title')}
            meta={t('disclosure.updated', { time: updatedAt(UPDATED_AT.plans, locale) })}
          >
            <PlansSection items={planTexts} />
          </Section>

          <Section
            id="courseGuide"
            index="03"
            className="@container lg:col-span-7"
            title={t('disclosure.sections.courseGuide.title')}
            meta={t('disclosure.updated', { time: updatedAt(UPDATED_AT.courseGuide, locale) })}
          >
            <CourseGuideSection />
          </Section>

          <Section
            id="expenses"
            index="04"
            className="lg:col-span-5"
            title={t('disclosure.sections.expenses.title')}
            meta={t('disclosure.updated', { time: updatedAt(UPDATED_AT.expenses, locale) })}
          >
            <ExpensesSection rows={EXPENSE_BASE} texts={expenseTexts} locale={locale} />
          </Section>
        </div>
      </section>
    </>
  );
}
