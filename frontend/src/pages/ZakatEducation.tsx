/**
 * /zakat-education ("Zakat explained"): the overview page, and the parent of
 * the zakat tools and guides in their breadcrumbs (Home › Zakat › …).
 *
 * It used to publish an undated "~$4,000 USD" nisab resting on 85 g of gold.
 * It now takes the same treatment as /nisab and the calculator: the figure and
 * the mass both come from /api/nisab, and no dollar amount is printed unless
 * `hasUsableFigure` says we hold a price we can vouch for.
 *
 * It also carries what used to be /charity-in-islam (zakat and sadaqah) and the
 * eight groups who receive zakat, both folded until asked for.
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Calculator, CheckCircle2, ArrowRight, Coins, Scale, Wheat, Wallet } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import Disclosure from '../components/ui/Disclosure'
import { fetchNisab, hasUsableFigure, type Nisab as NisabData } from '../utils/nisabApi'
import { getBreadcrumbJsonLd } from '../utils/seo'
import { defineMessages, useFormat, useLocale, useT, LOCALES } from '../i18n'
import { C } from '../i18n/common'

const HEADING = 'text-3xl font-heading font-semibold text-primary-950'

const M = defineMessages({
  seoTitle: { en: 'Zakat explained: who pays, on what, and how much', ar: 'دليل الزكاة: على من تجب، وفي أي مال، وما مقدارها' },
  seoDescription: {
    en: 'Zakat is the third pillar of Islam. Learn who must pay it, on what wealth, how much is due, and who is entitled to receive it.',
    ar: 'الزكاة الركن الثالث من أركان الإسلام. تعرّف على من تجب عليه، وفي أي الأموال تجب، وما مقدارها، ومن يستحقها.',
  },
  eyebrow: { en: 'Zakat guide', ar: 'دليل الزكاة' },
  lead: { en: 'What zakat is, who owes it, on what, and how much.', ar: 'ما الزكاة، وعلى من تجب، وفي أي الأموال، وما مقدارها.' },
  calculateYourZakat: { en: 'Calculate your zakat', ar: 'احسب زكاتك' },
  tocTitle: { en: 'On this page', ar: 'في هذه الصفحة' },

  whatIsTitle: { en: 'What is zakat?', ar: 'ما الزكاة؟' },
  whatIsBody: {
    en: 'Zakat is one of the five pillars of Islam: a duty on every Muslim who meets the conditions below. The Arabic word comes from a root meaning both “to purify” and “to grow”: giving purifies wealth, and the giver grows by helping people in need.',
    ar: 'الزكاة ركن من أركان الإسلام الخمسة، فهي فريضة على كل مسلم تحققت فيه شروط وجوبها. وأصل الكلمة في اللغة يدل على الطهارة والنماء، ففيها تطهير للمال، ونماء للنفس وتزكية لها بالإحسان إلى المحتاجين.',
  },

  whoMustPayTitle: { en: 'Who must pay zakat?', ar: 'على من تجب الزكاة؟' },
  conditionsTitle: { en: 'The conditions', ar: 'شروط الوجوب' },
  condMuslim: { en: 'A Muslim', ar: 'أن يكون مسلمًا' },
  condAdult: { en: 'An adult of sound mind', ar: 'أن يكون بالغًا عاقلًا' },
  condNisab: { en: 'Who owns wealth at or above the nisab', ar: 'أن يملك مالًا يبلغ النصاب' },
  condHawl: { en: 'And has held it for a full lunar year', ar: 'أن يحول على هذا المال حول قمري كامل' },

  nisabTitle: { en: 'The nisab', ar: 'النصاب' },
  nisabBody: {
    en: 'The nisab is the minimum wealth a Muslim must own before zakat is due.',
    ar: 'النصاب هو الحدّ الأدنى من المال الذي إذا ملكه المسلم وجبت عليه الزكاة.',
  },
  currentNisabGold: { en: 'Current nisab (gold)', ar: 'النصاب الحالي (بالذهب)' },
  gramsAsOf: { en: '{grams} g of gold, at the price of {date}', ar: '{grams} غرام من الذهب، بسعر {date}' },
  gramsOfGold: { en: '{grams} g of gold', ar: '{grams} غرام من الذهب' },
  setWeight: { en: 'a set weight of gold', ar: 'وزن محدد من الذهب' },
  noFigure: {
    en: 'We show a dollar figure only while we have a price we can stand behind. Multiply the weight by today’s price per gram.',
    ar: 'لا نعرض مبلغًا بالدولار إلا ونحن نملك سعرًا موثوقًا. اضرب الوزن في سعر الغرام اليوم.',
  },
  nisabLink: { en: 'The current nisab, and how it is worked out', ar: 'النصاب الحالي وطريقة حسابه' },

  dueOnTitle: { en: 'What zakat is due on', ar: 'الأموال التي تجب فيها الزكاة' },
  dueOnBody: {
    en: 'Zakat is 2.5% of cash and savings, gold and silver, investments, and business stock, once their total has stayed at or above the nisab for a lunar year. Your home, car and personal belongings are not counted.',
    ar: 'الزكاة ربع العشر (2.5%) من النقود والمدخرات، والذهب والفضة، والاستثمارات، وعروض التجارة، متى بلغ مجموعها النصاب وحال عليه الحول القمري. ولا يُحتسب فيها البيت الذي تسكنه، ولا سيارتك، ولا متاعك الشخصي.',
  },

  moreTitle: { en: 'Who receives it, and how it differs from sadaqah', ar: 'مستحقوها، والفرق بينها وبين الصدقة' },
  recipientsTitle: { en: 'Who receives zakat', ar: 'مستحقو الزكاة' },
  recipientsSummary: { en: 'Eight groups named in the Qur’an (9:60)', ar: 'ثمانية أصناف ذكرها القرآن الكريم (التوبة: 60)' },
  recipientsIntro: { en: 'The Qur’an (9:60) names eight groups:', ar: 'ذكر القرآن الكريم (سورة التوبة، الآية 60) ثمانية أصناف:' },
  rPoor: { en: 'The poor', ar: 'الفقراء' },
  rNeedy: { en: 'The needy', ar: 'المساكين' },
  rAdmin: { en: 'Those who administer zakat', ar: 'العاملون على الزكاة' },
  rHearts: { en: 'Those whose hearts are to be reconciled', ar: 'المؤلفة قلوبهم' },
  rCaptives: { en: 'Freeing captives', ar: 'في الرقاب (تحرير الرقاب)' },
  rDebt: { en: 'People in debt', ar: 'الغارمون (المدينون)' },
  rCause: { en: 'In the cause of God', ar: 'في سبيل الله' },
  rTravelers: { en: 'Stranded travelers', ar: 'ابن السبيل (المسافر المنقطع)' },

  zakatSadaqahTitle: { en: 'Zakat and sadaqah', ar: 'الزكاة والصدقة' },
  zakatSadaqahSummary: { en: 'One is obligatory, the other voluntary', ar: 'الأولى فريضة، والثانية تطوّع' },
  zakatObligatory: { en: 'Zakat is obligatory:', ar: 'الزكاة فريضة:' },
  zakatObligatoryBody: {
    en: '2.5% of qualifying wealth, given to the eight groups above.',
    ar: 'ربع العشر (2.5%) من المال الذي تجب فيه، تُدفع إلى الأصناف الثمانية المذكورة أعلاه.',
  },
  sadaqahVoluntary: { en: 'Sadaqah is voluntary:', ar: 'الصدقة تطوّع:' },
  sadaqahVoluntaryBody: {
    en: 'any amount, at any time, to anyone in need, and it includes your time and good deeds.',
    ar: 'بأي مقدار، وفي أي وقت، لكل محتاج، ويدخل فيها بذل الوقت وفعل الخير.',
  },

  toolsTitle: { en: 'Work out what you owe', ar: 'احسب ما عليك' },
  toolsLead: { en: 'Calculators and guides for each kind of giving.', ar: 'حاسبات وأدلة لكل نوع من أنواع العطاء.' },
  calcBlurb: {
    en: 'Add up what you own and owe, and compare it with today’s nisab.',
    ar: 'اجمع ما تملكه وما عليك، وقارنه بنصاب اليوم.',
  },
  nisabBlurb: { en: 'The current threshold, dated, and how it is set.', ar: 'النصاب الحالي مؤرّخًا، وكيف يُقدَّر.' },
  goldBlurb: { en: 'Weighing and valuing gold, and worn jewelry.', ar: 'وزن الذهب وتقويمه، وحكم الحُليّ الملبوس.' },
  fitrBlurb: { en: 'The amount due for each person before Eid.', ar: 'المقدار الواجب عن كل فرد قبل العيد.' },
  kaffarahBlurb: { en: 'For a fast or an oath broken on purpose.', ar: 'لمن أفطر عمدًا أو حنث في يمينه.' },
})

const CONDITIONS = [M.condMuslim, M.condAdult, M.condNisab, M.condHawl]

const RECIPIENTS = [M.rPoor, M.rNeedy, M.rAdmin, M.rHearts, M.rCaptives, M.rDebt, M.rCause, M.rTravelers]

const TOOLS = [
  { path: '/zakat-calculator', name: C.zakatCalculator, blurb: M.calcBlurb, icon: Calculator },
  { path: '/nisab', name: C.nisab, blurb: M.nisabBlurb, icon: Scale },
  { path: '/zakat-on-gold', name: C.zakatOnGold, blurb: M.goldBlurb, icon: Coins },
  { path: '/zakat-al-fitr-calculator', name: C.zakatAlFitrCalculator, blurb: M.fitrBlurb, icon: Wheat },
  { path: '/kaffarah-calculator', name: C.kaffarahCalculator, blurb: M.kaffarahBlurb, icon: Wallet },
]

type TocItem = { id: string; label: string }

/** "On this page": a sticky column on desktop, a collapsed list on a phone. */
const Toc = ({ label, items, mobile = false }: { label: string; items: TocItem[]; mobile?: boolean }) =>
  mobile ? (
    <details className="disclosure lg:hidden">
      <summary>
        <span className="disclosure-title">{label}</span>
      </summary>
      <ol className="space-y-1 text-sm">
        {items.map((item) => (
          <li key={item.id}>
            <a href={`#${item.id}`} className="link inline-block py-1.5">{item.label}</a>
          </li>
        ))}
      </ol>
    </details>
  ) : (
    <nav aria-label={label} className="hidden lg:block">
      <div className="sticky top-28">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-gray-500">{label}</p>
        <ol className="space-y-1 border-s border-sand-300 text-sm">
          {items.map((item) => (
            <li key={item.id}>
              <a
                href={`#${item.id}`}
                className="-ms-px block border-s-2 border-transparent py-1.5 ps-4 text-gray-600 hover:border-primary-700 hover:text-primary-900"
              >
                {item.label}
              </a>
            </li>
          ))}
        </ol>
      </div>
    </nav>
  )

const ZakatEducation = () => {
  const t = useT()
  const locale = useLocale()
  const fmt = useFormat()
  const [nisab, setNisab] = useState<NisabData | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let active = true
    void fetchNisab().then((data) => {
      if (!active) return
      setNisab(data)
      setLoaded(true)
    })
    return () => {
      active = false
    }
  }, [])

  // The single gate on printing money on this page.
  const showFigure = loaded && hasUsableFigure(nisab)
  // The mass is stated as ours, so it is read from the snapshot, never written
  // into the markup. It survives staleness: the method never expires.
  const goldGrams = nisab?.gold_grams ?? null

  const usd = (amount: number) => fmt.money(Math.round(amount) * 100)
  const grams = (g: number) => fmt.number(g)

  const prefix = LOCALES[locale].prefix
  const jsonLd = [
    getBreadcrumbJsonLd([
      { name: t(C.home), path: prefix || '/' },
      { name: t(C.zakatEducation), path: `${prefix}/zakat-education` },
    ]),
  ]

  const toc: TocItem[] = [
    { id: 'what-is-zakat', label: t(M.whatIsTitle) },
    { id: 'who-must-pay', label: t(M.whoMustPayTitle) },
    { id: 'due-on', label: t(M.dueOnTitle) },
    { id: 'receives', label: t(M.moreTitle) },
    { id: 'zakat-tools', label: t(M.toolsTitle) },
  ]

  return (
    <div className="bg-white">
      <SEOHead title={t(M.seoTitle)} description={t(M.seoDescription)} canonicalPath="/zakat-education" jsonLd={jsonLd} />
      <PageHeader
        eyebrow={t(M.eyebrow)}
        title={t(C.zakatEducation)}
        description={t(M.lead)}
        actions={
          <Link to="/zakat-calculator" className="btn-secondary gap-2">
            <Calculator className="h-5 w-5" aria-hidden="true" />
            {t(M.calculateYourZakat)}
          </Link>
        }
      />

      <div className="section-container py-10 sm:py-14">
        <div className="lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-12 xl:gap-16">
          <Toc label={t(M.tocTitle)} items={toc} />

          <div className="min-w-0 max-w-3xl">
            <div className="mb-10 lg:hidden">
              <Toc label={t(M.tocTitle)} items={toc} mobile />
            </div>
            <div className="space-y-12 sm:space-y-14">

            <section id="what-is-zakat" className="scroll-mt-28" aria-labelledby="what-is-zakat-title">
              <h2 id="what-is-zakat-title" className={HEADING}>{t(M.whatIsTitle)}</h2>
              <p className="prose mt-4 text-lg">{t(M.whatIsBody)}</p>
            </section>

            <section id="who-must-pay" className="scroll-mt-28" aria-labelledby="who-must-pay-title">
              <h2 id="who-must-pay-title" className={HEADING}>{t(M.whoMustPayTitle)}</h2>
              <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
                <div className="card">
                  <h3 className="card-title mb-4">{t(M.conditionsTitle)}</h3>
                  <ul className="space-y-3">
                    {CONDITIONS.map((condition) => (
                      <li key={condition.en} className="flex items-start gap-2.5">
                        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary-700" aria-hidden="true" />
                        <span className="text-gray-700">{t(condition)}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="card-tinted flex flex-col">
                  <h3 className="card-title mb-2">{t(M.nisabTitle)}</h3>
                  <p className="mb-4 text-gray-700">{t(M.nisabBody)}</p>
                  <div className="rounded-xl bg-white p-4 ring-1 ring-sand-200">
                    <p className="text-sm text-gray-600">{t(M.currentNisabGold)}</p>
                    {showFigure && nisab ? (
                      <>
                        <p className="mt-0.5 font-heading text-3xl font-semibold text-primary-950 tabular-nums">
                          {usd(nisab.nisab_gold_usd as number)}
                        </p>
                        <p className="mt-1 text-xs text-gray-600">
                          {t(M.gramsAsOf, { grams: goldGrams === null ? null : grams(goldGrams), date: fmt.date(nisab.as_of, 'long') })}
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="mt-0.5 text-lg font-semibold text-gray-900">
                          {goldGrams !== null ? t(M.gramsOfGold, { grams: grams(goldGrams) }) : t(M.setWeight)}
                        </p>
                        {loaded && <p className="mt-1 text-xs text-gray-600">{t(M.noFigure)}</p>}
                      </>
                    )}
                  </div>
                  <Link to="/nisab" className="link mt-4 inline-flex items-center gap-1.5">
                    {t(M.nisabLink)}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </section>

            <section id="due-on" className="scroll-mt-28" aria-labelledby="due-on-title">
              <h2 id="due-on-title" className={HEADING}>{t(M.dueOnTitle)}</h2>
              <p className="prose mt-4 text-lg">{t(M.dueOnBody)}</p>
            </section>

            {/* Longer reference, folded */}
            <section id="receives" className="scroll-mt-28 space-y-3" aria-labelledby="receives-title">
              <h2 id="receives-title" className={`${HEADING} mb-5`}>{t(M.moreTitle)}</h2>
              <Disclosure title={t(M.recipientsTitle)} summary={t(M.recipientsSummary)}>
                <p className="text-gray-700">{t(M.recipientsIntro)}</p>
                <ol className="list-decimal space-y-1 ps-6 text-gray-700">
                  {RECIPIENTS.map((group) => (
                    <li key={group.en}>{t(group)}</li>
                  ))}
                </ol>
              </Disclosure>

              <Disclosure title={t(M.zakatSadaqahTitle)} summary={t(M.zakatSadaqahSummary)}>
                <p className="leading-relaxed text-gray-700">
                  <strong className="text-gray-900">{t(M.zakatObligatory)}</strong> {t(M.zakatObligatoryBody)}
                </p>
                <p className="leading-relaxed text-gray-700">
                  <strong className="text-gray-900">{t(M.sadaqahVoluntary)}</strong> {t(M.sadaqahVoluntaryBody)}
                </p>
              </Disclosure>
            </section>

            <section id="zakat-tools" className="scroll-mt-28" aria-labelledby="zakat-tools-title">
              <h2 id="zakat-tools-title" className={HEADING}>{t(M.toolsTitle)}</h2>
              <p className="mt-2 text-gray-600">{t(M.toolsLead)}</p>
              <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {TOOLS.map((tool) => (
                  <Link key={tool.path} to={tool.path} className="card-media group flex-row items-start gap-4 p-5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-50">
                      <tool.icon className="h-5 w-5 text-primary-700" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 font-semibold text-gray-900 group-hover:text-primary-800">
                        {t(tool.name)}
                        <ArrowRight className="h-4 w-4 text-primary-700" aria-hidden="true" />
                      </span>
                      <span className="mt-1 block text-sm text-gray-600">{t(tool.blurb)}</span>
                    </span>
                  </Link>
                ))}
              </div>
            </section>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default ZakatEducation
