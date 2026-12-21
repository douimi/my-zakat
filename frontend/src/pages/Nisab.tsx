/**
 * /nisab — the current zakat threshold, dated, with the method behind it.
 *
 * The page has two faces. When `hasUsableFigure` is true it leads with the
 * dollar figure and the date the price was taken. When it is false — a stale
 * price, or an unreachable endpoint — it prints no dollar amount anywhere on
 * the page, including in the worked example, and shows the method instead. A
 * wrong number carrying a date reads as authoritative; the absence of one at
 * least tells the truth.
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Calculator, Coins, Wallet, Wheat, Info, ArrowRight } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import Disclosure from '../components/ui/Disclosure'
import { fetchNisab, hasUsableFigure, type Nisab as NisabData } from '../utils/nisabApi'
import { currentYear, getBreadcrumbJsonLd, getFaqJsonLd } from '../utils/seo'
import { defineMessages, useFormat, useLocale, useT, LOCALES } from '../i18n'
import { C } from '../i18n/common'

const HEADING = 'text-3xl font-heading font-semibold text-primary-950'
const PROSE = 'text-gray-700 leading-relaxed'

const M = defineMessages({
  seoTitle: {
    en: 'Nisab {year}: the current gold and silver threshold for zakat',
    ar: 'النصاب {year}: نصاب الزكاة الحالي بالذهب والفضة',
  },
  seoDescription: {
    en: 'The nisab is the minimum wealth at which zakat becomes due. See the current gold and silver thresholds in USD, the date they were taken, and how they are worked out.',
    ar: 'النصاب هو الحدّ الأدنى من المال الذي تجب عنده الزكاة. اطّلع على نصاب الذهب والفضة الحالي بالدولار الأمريكي، وتاريخ احتسابه، وطريقة حسابه.',
  },
  eyebrow: { en: 'Zakat guide', ar: 'دليل الزكاة' },
  title: { en: 'Nisab: the threshold at which zakat becomes due', ar: 'النصاب: الحدّ الذي تجب عنده الزكاة' },
  lead: {
    en: 'The nisab is the value of a fixed weight of gold or of silver, so it has no fixed dollar amount: it moves with the price of the metals.',
    ar: 'النصاب هو قيمة وزن محدد من الذهب أو من الفضة، فليس له مبلغ ثابت بالدولار، بل يتغير بتغيّر أسعار المعدنين.',
  },

  // Masses
  goldMass: { en: '{grams} g of gold', ar: '{grams} غرام من الذهب' },
  goldMassWords: { en: 'a set weight of gold', ar: 'وزن محدد من الذهب' },
  silverMass: { en: '{grams} g of silver', ar: '{grams} غرام من الفضة' },
  silverMassWords: { en: 'a set weight of silver', ar: 'وزن محدد من الفضة' },
  gramsWord: { en: '{grams} grams', ar: '{grams} غرام' },
  gramsWordWords: { en: 'a set weight', ar: 'وزن محدد' },

  // FAQ
  faq1Q: { en: 'What is the nisab for zakat?', ar: 'ما نصاب الزكاة؟' },
  faq1A: {
    en: 'Nisab is the minimum amount of wealth a Muslim must hold before zakat becomes due on it. If your qualifying wealth stays at or above that threshold for a full lunar year, zakat is due at 2.5% of it; below the threshold, nothing is owed. The threshold is not a fixed sum of money: it is the value of a set weight of gold or of silver, so it moves with their prices.',
    ar: 'النصاب هو الحدّ الأدنى من المال الذي يجب أن يملكه المسلم حتى تجب عليه فيه الزكاة. فإذا بقي مالك الزكوي بالغًا هذا الحدّ أو زائدًا عليه حولًا قمريًا كاملًا، وجب فيه ربع العشر (2.5%)؛ وإن كان دونه فلا شيء عليك. وليس النصاب مبلغًا ثابتًا من المال، بل هو قيمة وزن محدد من الذهب أو من الفضة، فيتغير بتغيّر أسعارهما.',
  },
  faq2Q: { en: 'Is the nisab based on gold or silver?', ar: 'هل يُقدَّر النصاب بالذهب أم بالفضة؟' },
  faq2A: {
    en: 'Both are in use, and there is no single agreed answer on which one to apply. The silver threshold is far lower, so it brings more people into zakat and more wealth to those entitled to receive it, and many scholars prefer it for that reason. Others hold that gold is the sounder benchmark today, because silver has lost a great deal of value against everyday goods since the two were set as equal. If you follow a particular school or teacher, follow their position.',
    ar: 'كلاهما معمول به، ولا يوجد قول واحد متفق عليه في أيّهما يُعتمد. فنصاب الفضة أدنى بكثير من نصاب الذهب، فيُدخل في الزكاة عددًا أكبر من الناس، ويوصل إلى مستحقيها مالًا أكثر، ولذلك يرجّحه كثير من العلماء. ويرى آخرون أن الذهب هو المعيار الأسلم في زماننا، لأن الفضة فقدت كثيرًا من قيمتها مقارنةً بالسلع اليومية منذ أن جُعل النصابان متكافئين. فإن كنت تتبع مذهبًا معيّنًا أو شيخًا بعينه، فاتبع قوله.',
  },
  faq3Q: { en: 'How much is the nisab in {year}?', ar: 'كم يبلغ النصاب في عام {year}؟' },
  faq3AFigure: {
    en: 'There is no fixed figure for the year: the nisab follows the price of gold and silver, so it changes whenever they do. The current thresholds, with the date of the prices behind them, are at the top of this page. We publish them only while the price is recent enough for us to stand behind.',
    ar: 'ليس للنصاب رقم ثابت طوال العام، فهو يتبع أسعار الذهب والفضة ويتغير بتغيّرها. وتجد النصاب الحالي في أعلى هذه الصفحة، مع تاريخ الأسعار التي حُسب على أساسها. ولا ننشره إلا ما دام السعر الذي بُني عليه حديثًا بما يكفي لنطمئن إليه.',
  },
  faq3AMethod: {
    en: 'There is no fixed figure for the year: the nisab follows the price of gold and silver, so it changes whenever they do. We are not showing a dollar amount right now because we don’t have a price recent enough to stand behind. To work it out yourself, multiply {goldMass}, or {silverMass}, by today’s price per gram.',
    ar: 'ليس للنصاب رقم ثابت طوال العام، فهو يتبع أسعار الذهب والفضة ويتغير بتغيّرها. ولا نعرض الآن مبلغًا بالدولار لأننا لا نملك سعرًا حديثًا بما يكفي لنطمئن إليه. ولتحسبه بنفسك، احسب قيمة {goldMass} أو {silverMass} بسعر الغرام اليوم.',
  },
  faq4Q: { en: 'Does the nisab change?', ar: 'هل يتغير النصاب؟' },
  faq4A: {
    en: 'Yes, all the time. Because it is the value of a weight of metal rather than a sum of money, it rises and falls with the price of gold and silver, and it can differ noticeably from one year to the next. That is why any threshold you read should carry a date, and why last year’s figure is not a safe substitute for today’s.',
    ar: 'نعم، باستمرار. فلأنه قيمة وزن من المعدن لا مبلغ من المال، فإنه يرتفع وينخفض مع أسعار الذهب والفضة، وقد يختلف اختلافًا ملحوظًا من عام إلى آخر. ولهذا ينبغي أن يكون كل نصاب تقرؤه مقرونًا بتاريخ احتسابه، ولا يصح الاعتماد على رقم العام الماضي بدلًا من رقم اليوم.',
  },
  faq5Q: { en: 'Do I pay zakat if I am just below the nisab?', ar: 'هل تجب عليّ الزكاة إن كان مالي دون النصاب بقليل؟' },
  faq5A: {
    en: 'No. Zakat is not due on wealth that stays below the threshold; that is what the threshold is for. Sadaqah, voluntary charity, is open to you whatever you own, and it is encouraged. If you are close to the line, note that the silver threshold is the lower of the two, so which one you follow can change the answer.',
    ar: 'لا. لا تجب الزكاة في مال بقي دون النصاب، فهذه هي فائدة النصاب. أما الصدقة، وهي العطاء التطوعي، فبابها مفتوح لك مهما كان مالك، وهي مستحبة مرغَّب فيها. وإن كنت قريبًا من الحدّ فتنبّه إلى أن نصاب الفضة هو الأدنى من النصابين، فقد يتغير الجواب بحسب النصاب الذي تأخذ به.',
  },
  faq6Q: { en: 'Does the nisab apply per person or per household?', ar: 'هل يُعتبر النصاب لكل فرد أم لكل أسرة؟' },
  faq6A: {
    en: 'Zakat is worked out per person, on the wealth each individual owns, not on a household total. A husband and wife each measure their own qualifying wealth against the nisab instead of pooling it, and jointly owned assets are generally counted by each owner’s share. Where finances are genuinely mixed together it is less clear-cut, so ask a scholar how to divide them.',
    ar: 'تُحسب الزكاة على كل فرد في المال الذي يملكه، لا على مجموع أموال الأسرة. فيقيس كلٌّ من الزوج والزوجة ماله الزكوي على النصاب منفردًا دون ضمّه إلى مال الآخر، والأموال المشتركة تُحسب في الغالب بحصة كل مالك منها. وحيث تكون الأموال متداخلة فعلًا يكون الأمر أقل وضوحًا، فاسأل أهل العلم عن كيفية قسمتها.',
  },

  // 1. The figure
  currentThreshold: { en: 'The current threshold', ar: 'النصاب الحالي' },
  checking: { en: 'Checking the latest gold and silver prices…', ar: 'جارٍ التحقق من أحدث أسعار الذهب والفضة…' },
  goldNisab: { en: 'Gold nisab', ar: 'نصاب الذهب' },
  silverNisab: { en: 'Silver nisab', ar: 'نصاب الفضة' },
  asOf: { en: 'as of {date}', ar: 'بتاريخ {date}' },
  source: { en: ' · source: {source}', ar: ' · المصدر: {source}' },
  noFigure: {
    en: 'We show the threshold in dollars only when we have a price we can stand behind. Right now we don’t, so here is the method instead: work it out with today’s gold or silver price.',
    ar: 'لا نعرض النصاب بالدولار إلا حين يكون لدينا سعر موثوق. وليس لدينا ذلك الآن، فإليك طريقة الحساب بدلًا منه: احسبه بسعر الذهب أو الفضة اليوم.',
  },

  // 2. What it is
  whatTitle: { en: 'What the nisab is', ar: 'ما النصاب' },
  whatBody: {
    en: 'Nisab is the minimum amount of wealth a Muslim must hold, for a full lunar year, before zakat becomes due on it. Below the nisab, no zakat is owed. At or above it, zakat is due at 2.5% of the qualifying wealth.',
    ar: 'النصاب هو الحدّ الأدنى من المال الذي يجب أن يملكه المسلم حولًا قمريًا كاملًا حتى تجب فيه الزكاة. فما كان دون النصاب فلا زكاة فيه، وما بلغه أو زاد عليه وجب فيه ربع العشر (2.5%) من المال الزكوي.',
  },

  // 3-5. Method, gold or silver, worked example
  methodTitle: { en: 'How it is worked out', ar: 'طريقة حسابه' },
  methodSummary: {
    en: 'The weights behind the figure, and the other convention in use',
    ar: 'الأوزان التي يقوم عليها الرقم، والتقدير الآخر المعمول به',
  },
  methodP1: {
    en: 'We use {gold} of gold and {silver} of silver, the same threshold our zakat calculator measures against. Multiply the weight by today’s price per gram and you have the threshold in your own currency.',
    ar: 'نعتمد نصابًا قدره {gold} من الذهب أو {silver} من الفضة، وهو النصاب نفسه الذي تقيس عليه حاسبة الزكاة لدينا. اضرب الوزن في سعر الغرام اليوم تحصل على النصاب بعملتك.',
  },
  methodP2: {
    en: 'These weights are the Hanafi conversion of 20 mithqal of gold and 200 dirhams of silver. Another common convention rounds the same measures to 85 grams and 595 grams. The difference is small, but it is real.',
    ar: 'وهذه الأوزان هي تقدير الحنفية لعشرين مثقالًا من الذهب ومئتي درهم من الفضة. وثمة تقدير آخر شائع يقرّب المقدارين نفسيهما إلى 85 غرامًا و595 غرامًا. والفرق بينهما يسير، لكنه حقيقي.',
  },
  goldOrSilverTitle: { en: 'Gold or silver?', ar: 'الذهب أم الفضة؟' },
  goldOrSilverSummary: {
    en: 'The silver threshold is the lower one; follow your school',
    ar: 'نصاب الفضة هو الأدنى؛ اتبع مذهبك',
  },
  goldOrSilverP1: {
    en: 'Scholars differ on which threshold to use. The silver nisab is far lower, so it brings more people into zakat and more wealth to those entitled to it; many scholars prefer it for that reason. Others hold that gold is the sounder benchmark today, because the value of silver against everyday goods has fallen a long way since the two thresholds were set as equal.',
    ar: 'اختلف العلماء في النصاب الذي يُعتمد. فنصاب الفضة أدنى بكثير، فيُدخل في الزكاة عددًا أكبر من الناس، ويوصل إلى مستحقيها مالًا أكثر، ولذلك يرجّحه كثير من العلماء. ويرى آخرون أن الذهب هو المعيار الأسلم في زماننا، لأن قيمة الفضة مقارنةً بالسلع اليومية تراجعت كثيرًا منذ أن جُعل النصابان متكافئين.',
  },
  goldOrSilverP2: {
    en: 'If you follow a particular school or teacher, follow their position.',
    ar: 'فإن كنت تتبع مذهبًا معيّنًا أو شيخًا بعينه، فاتبع قوله.',
  },
  exampleTitle: { en: 'A worked example', ar: 'مثال تطبيقي' },
  exampleSummary: {
    en: '$4,000 in savings, held for a lunar year',
    ar: 'مدخرات قدرها {savings} حال عليها حول قمري',
  },
  exampleNote: {
    en: 'Illustrative only. These round numbers are made up to show the arithmetic; they are not market data. Use the dated figures at the top of this page.',
    ar: 'للتوضيح فقط. الأرقام أدناه مفترضة لبيان طريقة الحساب، وليست أسعارًا من السوق. اعتمد الأرقام المؤرّخة في أعلى هذه الصفحة.',
  },
  exampleBody: {
    en: 'Suppose the silver nisab works out at $640 and you hold $4,000 in savings that you have had for a full lunar year. $4,000 is above $640, so zakat is due: 2.5% of $4,000 is $100.',
    ar: 'لنفترض أن نصاب الفضة يبلغ {nisab}، وأن لديك مدخرات قدرها {savings} مضى عليها حول قمري كامل. ولأن {savings} أعلى من {nisab} فالزكاة واجبة: وربع العشر (2.5%) من {savings} يساوي {due}.',
  },

  // 6-8
  faqTitle: { en: 'Common questions', ar: 'أسئلة شائعة' },
  tocTitle: { en: 'On this page', ar: 'في هذه الصفحة' },
  methodSection: { en: 'Working it out', ar: 'طريقة الحساب' },
  methodSectionLead: {
    en: 'The weights behind the figure, the gold-or-silver question, and an example.',
    ar: 'الأوزان التي يقوم عليها الرقم، ومسألة الذهب أو الفضة، ومثال تطبيقي.',
  },
  workOutLead: {
    en: 'Our calculators measure your wealth against this nisab.',
    ar: 'تقيس حاسباتنا مالك على هذا النصاب.',
  },
  disclaimer: {
    en: 'This page is general guidance, not a religious ruling. Zakat depends on your circumstances; for anything specific to your situation, please ask a qualified scholar.',
    ar: 'هذه الصفحة إرشاد عام، وليست فتوى شرعية. فالزكاة تختلف باختلاف الأحوال، وفي كل ما يخصّ حالتك تحديدًا يُرجى سؤال عالم مؤهَّل.',
  },
  workOutTitle: { en: 'Work out what you owe', ar: 'احسب ما عليك' },
  calcBlurb: {
    en: 'Add up your cash, gold, investments and business assets, and see whether they reach the nisab.',
    ar: 'اجمع نقودك وذهبك واستثماراتك وأصول تجارتك، واعرف هل بلغت النصاب.',
  },
  goldBlurb: {
    en: 'What is due on jewelry, coins and bars, from their weight and karat.',
    ar: 'الزكاة الواجبة في الحُليّ والعملات والسبائك بحسب الوزن والعيار.',
  },
  fitrBlurb: {
    en: 'The amount due for each person before the Eid prayer at the end of Ramadan.',
    ar: 'المقدار الواجب عن كل فرد قبل صلاة العيد في ختام رمضان.',
  },
  kaffarahBlurb: {
    en: 'The expiation for a fast or an oath broken on purpose, worked out by the number of days.',
    ar: 'كفارة الإفطار المتعمَّد في رمضان أو الحنث في اليمين، محسوبة بعدد الأيام.',
  },
})

const CALCULATORS = [
  { path: '/zakat-calculator', name: C.zakatCalculator, blurb: M.calcBlurb, icon: Calculator },
  { path: '/zakat-on-gold', name: C.zakatOnGold, blurb: M.goldBlurb, icon: Coins },
  { path: '/zakat-al-fitr-calculator', name: C.zakatAlFitrCalculator, blurb: M.fitrBlurb, icon: Wheat },
  { path: '/kaffarah-calculator', name: C.kaffarahCalculator, blurb: M.kaffarahBlurb, icon: Wallet },
]

/** "https://api.metals.dev/v1/latest" reads better as "metals.dev". */
const sourceLabel = (source: string) => {
  try {
    return new URL(source).hostname.replace(/^(api|www)\./, '')
  } catch {
    return source
  }
}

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

const Nisab = () => {
  const t = useT()
  const locale = useLocale()
  const fmt = useFormat()
  const [nisab, setNisab] = useState<NisabData | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let active = true
    fetchNisab().then((data) => {
      if (!active) return
      setNisab(data)
      setLoaded(true)
    })
    return () => {
      active = false
    }
  }, [])

  // The single gate on printing money. Nothing else on this page may decide it.
  const showFigure = loaded && hasUsableFigure(nisab)

  const usd = (amount: number) => fmt.money(Math.round(amount) * 100)
  const asOfDate = (iso: string | null) => fmt.date(iso, 'long')
  const num = (n: number) => fmt.number(n)

  // The masses come from the snapshot wherever the page states them as ours.
  // nisab.gold_grams is a setting precisely so the foundation can follow the
  // other convention without a code change; a hardcoded "87.48" in the prose
  // would contradict the dollar figure the moment it did. They survive
  // staleness (the method never expires), so they need no gate of their own.
  // The 85 g / 595 g sentence stays literal: that is a fact about other
  // conventions, not about our configuration.
  const goldGrams = nisab?.gold_grams ?? null
  const silverGrams = nisab?.silver_grams ?? null
  const goldMass = goldGrams !== null ? t(M.goldMass, { grams: num(goldGrams) }) : t(M.goldMassWords)
  const silverMass = silverGrams !== null ? t(M.silverMass, { grams: num(silverGrams) }) : t(M.silverMassWords)
  const goldGramsWord = goldGrams !== null ? t(M.gramsWord, { grams: num(goldGrams) }) : t(M.gramsWordWords)
  const silverGramsWord = silverGrams !== null ? t(M.gramsWord, { grams: num(silverGrams) }) : t(M.gramsWordWords)

  const year = currentYear()

  const howMuchAnswer = showFigure ? t(M.faq3AFigure) : t(M.faq3AMethod, { goldMass, silverMass })

  const faqs = [
    { question: t(M.faq1Q), answer: t(M.faq1A) },
    { question: t(M.faq2Q), answer: t(M.faq2A) },
    { question: t(M.faq3Q, { year }), answer: howMuchAnswer },
    { question: t(M.faq4Q), answer: t(M.faq4A) },
    { question: t(M.faq5Q), answer: t(M.faq5A) },
    { question: t(M.faq6Q), answer: t(M.faq6A) },
  ]

  const prefix = LOCALES[locale].prefix
  const jsonLd = [
    getBreadcrumbJsonLd([
      { name: t(C.home), path: prefix || '/' },
      { name: t(C.zakat), path: `${prefix}/zakat-education` },
      { name: t(C.nisab), path: `${prefix}/nisab` },
    ]),
    getFaqJsonLd(faqs),
  ]

  // Made-up round numbers for the worked example (Arabic only; English prints them as written).
  const exampleVars = {
    nisab: fmt.money(64000),
    savings: fmt.money(400000),
    due: fmt.money(10000),
  }

  const toc: TocItem[] = [
    { id: 'current-threshold', label: t(M.currentThreshold) },
    { id: 'what-nisab-is', label: t(M.whatTitle) },
    { id: 'working-it-out', label: t(M.methodSection) },
    { id: 'nisab-faq', label: t(M.faqTitle) },
    { id: 'nisab-tools', label: t(M.workOutTitle) },
  ]

  const metalCard = (label: string, figure: string | null, mass: string) => (
    <div className="rounded-xl bg-white p-5 ring-1 ring-sand-200">
      <p className="text-sm font-medium text-gray-600">{label}</p>
      {figure ? (
        <>
          <p className="mt-1 font-heading text-4xl font-semibold text-primary-950 tabular-nums">{figure}</p>
          <p className="mt-1 text-sm text-gray-600">{mass}</p>
        </>
      ) : (
        <p className="mt-1 text-2xl font-semibold text-gray-900">{mass}</p>
      )}
    </div>
  )

  return (
    <div className="bg-white">
      <SEOHead title={t(M.seoTitle, { year })} description={t(M.seoDescription)} canonicalPath="/nisab" jsonLd={jsonLd} />

      <PageHeader
        eyebrow={t(M.eyebrow)}
        title={t(M.title)}
        crumbs={[{ to: '/zakat-education', label: t(C.zakat) }]}
        crumbLabel={t(C.nisab)}
        description={t(M.lead)}
      />

      <div className="section-container py-10 sm:py-14">
        <div className="lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-12 xl:gap-16">
          <Toc label={t(M.tocTitle)} items={toc} />

          <div className="min-w-0 max-w-3xl">
            <div className="mb-10 lg:hidden">
              <Toc label={t(M.tocTitle)} items={toc} mobile />
            </div>
            <div className="space-y-12 sm:space-y-14">

            {/* 1. The figure, first */}
            <section id="current-threshold" className="card-tinted scroll-mt-28 sm:p-8" aria-labelledby="current-threshold-title">
              <h2 id="current-threshold-title" className="font-heading text-2xl font-semibold text-primary-950">
                {t(M.currentThreshold)}
              </h2>

              {!loaded && <p className={`${PROSE} mt-4`}>{t(M.checking)}</p>}

              {loaded && showFigure && nisab && (
                <>
                  <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {metalCard(t(M.goldNisab), usd(nisab.nisab_gold_usd as number), goldMass)}
                    {metalCard(t(M.silverNisab), usd(nisab.nisab_silver_usd as number), silverMass)}
                  </div>
                  {/* A citable statement says where it came from, not only
                      when. The source is withheld with the money. */}
                  <p className="mt-4 text-sm text-gray-600">
                    {t(M.asOf, { date: asOfDate(nisab.as_of) })}
                    {nisab.source ? <>{t(M.source, { source: sourceLabel(nisab.source) })}</> : null}
                  </p>
                </>
              )}

              {loaded && !showFigure && (
                <>
                  <p className={`${PROSE} mt-3`}>{t(M.noFigure)}</p>
                  <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {metalCard(t(M.goldNisab), null, goldMass)}
                    {metalCard(t(M.silverNisab), null, silverMass)}
                  </div>
                </>
              )}
            </section>

            {/* 2. What the nisab is */}
            <section id="what-nisab-is" className="scroll-mt-28" aria-labelledby="what-nisab-is-title">
              <h2 id="what-nisab-is-title" className={HEADING}>{t(M.whatTitle)}</h2>
              <p className={`${PROSE} prose mt-4 text-lg`}>{t(M.whatBody)}</p>
            </section>

            {/* 3-5. Method, gold or silver, worked example: folded. Summaries
                must not repeat the pinned sentences ("scholars differ",
                "85 g of gold", "grams of gold"): tests expect one match. */}
            <section id="working-it-out" className="scroll-mt-28 space-y-3" aria-labelledby="working-it-out-title">
              <h2 id="working-it-out-title" className={HEADING}>{t(M.methodSection)}</h2>
              <p className="pb-2 text-gray-600">{t(M.methodSectionLead)}</p>
              <Disclosure title={t(M.methodTitle)} summary={t(M.methodSummary)}>
                <p className={PROSE}>{t(M.methodP1, { gold: goldGramsWord, silver: silverGramsWord })}</p>
                <p className={PROSE}>{t(M.methodP2)}</p>
              </Disclosure>

              <Disclosure title={t(M.goldOrSilverTitle)} summary={t(M.goldOrSilverSummary)}>
                <p className={PROSE}>{t(M.goldOrSilverP1)}</p>
                <p className={PROSE}>{t(M.goldOrSilverP2)}</p>
              </Disclosure>

              {/* Withheld whenever the page is withholding dollar figures. */}
              {showFigure && (
                <Disclosure title={t(M.exampleTitle)} summary={t(M.exampleSummary, exampleVars)}>
                  <div className="flex items-start gap-3 rounded-lg border border-gray-200 bg-gray-50 p-4">
                    <Info className="mt-0.5 h-5 w-5 shrink-0 text-gray-500" aria-hidden="true" />
                    <p className="text-sm text-gray-600">{t(M.exampleNote)}</p>
                  </div>
                  <p className={PROSE}>{t(M.exampleBody, exampleVars)}</p>
                </Disclosure>
              )}
            </section>

            {/* 6. FAQ: the same text that goes into the FAQPage schema. */}
            <section id="nisab-faq" className="scroll-mt-28" aria-labelledby="nisab-faq-title">
              <h2 id="nisab-faq-title" className={`${HEADING} mb-5`}>{t(M.faqTitle)}</h2>
              <div className="card divide-y divide-gray-200 py-1 sm:py-1">
                {faqs.map((faq) => (
                  <Disclosure key={faq.question} variant="plain" title={faq.question}>
                    <p className={PROSE}>{faq.answer}</p>
                  </Disclosure>
                ))}
              </div>
            </section>

            {/* 7. The disclaimer: stays open */}
            <p className="alert-warning text-base leading-relaxed">
              <Info className="mt-1 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
              <span>{t(M.disclaimer)}</span>
            </p>

            {/* 8. The calculators */}
            <section id="nisab-tools" className="scroll-mt-28" aria-labelledby="nisab-tools-title">
              <h2 id="nisab-tools-title" className={HEADING}>{t(M.workOutTitle)}</h2>
              <p className="mt-2 text-gray-600">{t(M.workOutLead)}</p>
              <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {CALCULATORS.map((calc) => (
                  <Link key={calc.path} to={calc.path} className="card-media group flex-row items-start gap-4 p-5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-50">
                      <calc.icon className="h-5 w-5 text-primary-700" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 font-semibold text-gray-900 group-hover:text-primary-800">
                        {t(calc.name)}
                        <ArrowRight className="h-4 w-4 text-primary-700" aria-hidden="true" />
                      </span>
                      <span className="mt-1 block text-sm text-gray-600">{t(calc.blurb)}</span>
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

export default Nisab
