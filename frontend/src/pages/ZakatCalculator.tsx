/**
 * /zakat-calculator: the calculator, plus the content that makes it findable.
 *
 * Layout (2026-12 redesign): three steps. 1 What you own, 2 What you owe, on the
 * left; 3 Your result, in a panel that stays in view on desktop, with the nisab
 * the total is measured against, its date and source, and the one next action
 * ("Give my zakat", which carries the amount to /donate?zakat_amount=…). On a
 * phone the panel follows the form and the page scrolls to it after Calculate.
 *
 * The page used to seed its gold and silver price fields from two hardcoded
 * constants. The prices now come from /api/nisab at render time, and when we do
 * not hold a price we can vouch for the fields start empty and say so. There is
 * no fallback price, under any name: a made-up price produces a made-up zakat
 * figure, and that is worse than an empty box.
 */
import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { ArrowRight, CheckCircle2, AlertCircle, Info, RotateCcw, Scale, HelpCircle, Calculator } from 'lucide-react'
import { donationsAPI } from '../utils/api'
import type { ZakatCalculation, ZakatResult } from '../types'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import Disclosure from '../components/ui/Disclosure'
import { fetchNisab, hasUsableFigure, type Nisab as NisabData } from '../utils/nisabApi'
import {
  currentYear,
  getBreadcrumbJsonLd,
  getFaqJsonLd,
  getWebApplicationJsonLd,
  getHowToJsonLd,
} from '../utils/seo'
import { defineMessages, useFormat, useLocale, useT, LOCALES, type Message } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  title: {
    en: 'Zakat calculator {year}: how much zakat do I owe?',
    ar: 'حاسبة الزكاة {year}: كم تبلغ زكاتي؟',
  },
  seoDescription: {
    en: 'Work out the zakat you owe. Enter your cash, savings, gold, silver, investments and business assets, and compare them with the current nisab.',
    ar: 'احسب الزكاة الواجبة عليك: أدخل نقدك ومدخراتك وذهبك وفضتك واستثماراتك وأصول تجارتك، وقارنها بالنصاب الحالي.',
  },
  lead: {
    en: 'Add up what you own, take off what you owe, and see whether you are above the nisab. If you are, zakat is 2.5% of the total.',
    ar: 'اجمع ما تملكه، واطرح ما عليك من ديون، واعرف هل بلغ مالك النصاب. فإن بلغه، فالزكاة 2.5% من مجموعه.',
  },
  priceHint: { en: "Enter today's price per gram", ar: 'أدخل سعر الغرام اليوم' },
  unitGrams: { en: 'g', ar: 'غ' },

  // Masses stated as ours. The Arabic forms carry the metal so that each
  // sentence reads naturally.
  goldGramsText: { en: '{grams} grams', ar: '{grams} غرام من الذهب' },
  goldGramsWords: { en: 'a set weight of gold', ar: 'وزن محدد من الذهب' },
  silverGramsText: { en: '{grams} grams', ar: '{grams} غرام من الفضة' },
  silverGramsWords: { en: 'a set weight of silver', ar: 'وزن محدد من الفضة' },
  massSentence: {
    en: 'The threshold set by {gold} g of gold or {silver} g of silver at today’s price.',
    ar: 'الحدّ المقدَّر بـ{gold} غرام من الذهب أو {silver} غرام من الفضة بسعر اليوم.',
  },
  massSentenceWords: {
    en: 'The threshold set by a fixed weight of gold, or of silver, at today’s price.',
    ar: 'الحدّ المقدَّر بوزن محدد من الذهب أو من الفضة بسعر اليوم.',
  },

  // Errors
  missingPrice: {
    en: 'Add a price per gram for the metal you hold. We won’t fill in a price of our own.',
    ar: 'أدخل سعر الغرام للمعدن الذي تملكه، فنحن لا نضع سعرًا من عندنا بدلًا منه.',
  },
  nonNegative: {
    en: 'Please check that every amount is a number of 0 or more.',
    ar: 'يُرجى التأكد من أن كل قيمة رقم يساوي صفرًا أو أكثر.',
  },
  calcFailed: { en: 'We couldn’t calculate your zakat. Please try again.', ar: 'تعذّر حساب الزكاة. يُرجى المحاولة مرة أخرى.' },

  // Steps
  stepOf: { en: 'Step {n}', ar: 'الخطوة {n}' },
  step1Title: { en: 'What you own', ar: 'ما تملكه' },
  step1Lead: {
    en: 'Enter today’s value of each item. Leave a field at 0 if it doesn’t apply to you.',
    ar: 'أدخل قيمة كل بند اليوم، واترك الخانة على 0 إن لم تنطبق عليك.',
  },
  step2Title: { en: 'What you owe', ar: 'ما عليك من ديون' },
  step2Lead: {
    en: 'Debts you subtract before the 2.5% is applied.',
    ar: 'الديون التي تُطرح قبل احتساب نسبة 2.5%.',
  },
  step3Title: { en: 'Your result', ar: 'النتيجة' },

  // Groups and fields
  secCash: { en: 'Cash and savings', ar: 'النقد والمدخرات' },
  fCash: { en: 'Cash at home and in the bank', ar: 'النقد في البيت وفي البنك' },
  fReceivables: { en: 'Money owed to you', ar: 'الديون التي لك على الآخرين' },
  fStocks: { en: 'Stocks and bonds', ar: 'الأسهم والسندات' },
  fRetirement: { en: 'Retirement savings', ar: 'مدخرات التقاعد' },
  secMetals: { en: 'Gold and silver', ar: 'الذهب والفضة' },
  metalsNote: {
    en: "We don't have a live gold and silver price right now, so the price fields are empty rather than filled with a guess. Enter today's price per gram from a source you trust.",
    ar: 'لا يتوفر لدينا الآن سعر مباشر للذهب والفضة، لذا تُركت خانتا السعر فارغتين بدلًا من ملئهما بسعر تقديري. أدخل سعر الغرام اليوم من مصدر تثق به.',
  },
  metalsLive: {
    en: 'The prices are filled in from the latest market rate. You can change them.',
    ar: 'السعران مأخوذان من أحدث سعر في السوق، ويمكنك تعديلهما.',
  },
  fGoldWeight: { en: 'Gold weight (grams)', ar: 'وزن الذهب (بالغرام)' },
  fGoldPrice: { en: 'Gold price per gram', ar: 'سعر غرام الذهب' },
  fSilverWeight: { en: 'Silver weight (grams)', ar: 'وزن الفضة (بالغرام)' },
  fSilverPrice: { en: 'Silver price per gram', ar: 'سعر غرام الفضة' },
  secBusiness: { en: 'Business and investments', ar: 'التجارة والاستثمارات' },
  fBusinessGoods: { en: 'Business inventory', ar: 'عروض التجارة (البضائع والمخزون)' },
  fAgriculture: { en: 'Agricultural produce', ar: 'المحاصيل الزراعية' },
  fInvestmentProperty: { en: 'Property held for resale', ar: 'عقارات مشتراة لإعادة البيع' },
  fLivestock: { en: 'Livestock (value)', ar: 'قيمة الماشية' },
  secOther: { en: 'Other assets', ar: 'أصول أخرى' },
  fOtherValuables: { en: 'Other valuables', ar: 'مقتنيات أخرى ذات قيمة' },
  fOtherAssets: { en: 'Other zakatable assets', ar: 'أموال زكوية أخرى' },
  fLiabilities: { en: 'Debts to subtract', ar: 'الديون التي تُطرح' },

  // Field help (collapsed until asked for)
  helpFor: { en: 'About “{label}”', ar: 'شرح «{label}»' },
  hReceivables: {
    en: 'Loans you have made and expect to be repaid.',
    ar: 'القروض التي أقرضتها وتتوقع استردادها.',
  },
  hStocks: {
    en: 'The current market value of the shares, funds and bonds you hold.',
    ar: 'القيمة السوقية الحالية لما تملكه من أسهم وصناديق وسندات.',
  },
  hRetirement: {
    en: 'The balance you are able to access.',
    ar: 'الرصيد الذي يمكنك التصرف فيه.',
  },
  hGoldWeight: {
    en: 'The total weight of your gold in grams. Leave out the weight of any stones. Sorting pieces by karat is explained in the zakat on gold guide.',
    ar: 'الوزن الإجمالي لذهبك بالغرام، دون وزن ما فيه من أحجار. ويشرح دليل زكاة الذهب كيف تفرز القطع بحسب العيار.',
  },
  hInvestmentProperty: {
    en: 'Property you bought in order to sell it, at today’s value. Your own home is not counted.',
    ar: 'العقار الذي اشتريته بقصد بيعه، بقيمته اليوم. أما بيتك الذي تسكنه فلا يُحتسب.',
  },
  hLiabilities: {
    en: 'Scholars differ on which debts to subtract. Many subtract debts that are due now, such as this month’s rent or an overdue bill. For a long-term debt such as a mortgage, others subtract only the installments due within the year. Enter the amount that matches the view you follow.',
    ar: 'اختلف العلماء في الديون التي تُطرح. فكثير منهم يطرحون الديون الحالّة، كإيجار هذا الشهر أو فاتورة متأخرة. أما الدين طويل الأجل كالرهن العقاري، فيرى آخرون أن يُطرح منه ما يحلّ من أقساط خلال العام فقط. أدخل المبلغ الذي يوافق القول الذي تأخذ به.',
  },
  whichDebts: { en: 'Which debts should I enter?', ar: 'ما الديون التي أُدخلها؟' },

  calculating: { en: 'Calculating…', ar: 'جارٍ الحساب…' },
  calculateZakat: { en: 'Calculate zakat', ar: 'احسب الزكاة' },
  startOver: { en: 'Start over', ar: 'ابدأ من جديد' },

  // Result panel
  emptyTitle: { en: 'Your result appears here', ar: 'ستظهر نتيجتك هنا' },
  emptyBody: {
    en: 'Fill in steps 1 and 2, then select “Calculate zakat”.',
    ar: 'املأ الخطوتين 1 و2، ثم اضغط «احسب الزكاة».',
  },
  noThresholdTitle: { en: 'No threshold to compare against', ar: 'لا يوجد حدّ للمقارنة' },
  noThresholdBody: {
    en: 'No gold price was entered, and we have none recent enough to rely on, so we can’t tell whether you are above the nisab. We won’t invent a price. Enter the gold price per gram in step 1 and calculate again.',
    ar: 'لم يُدخَل سعر للذهب، ولا نملك سعرًا حديثًا يمكن الاعتماد عليه، فلا نستطيع أن نحكم هل بلغ مالك النصاب. ولن نختلق سعرًا من عندنا. أدخل سعر غرام الذهب في الخطوة 1 ثم أعد الحساب.',
  },
  nisabIs: {
    en: 'The nisab is {gold} of gold, or {silver} of silver, at the market price on the day you work it out.',
    ar: 'النصاب {gold}، أو {silver}، بسعر السوق في اليوم الذي تحسب فيه زكاتك.',
  },
  belowTitle: { en: 'Below the nisab: no zakat is due', ar: 'دون النصاب: لا زكاة عليك' },
  belowBody: {
    en: 'Zakat is not obligatory on this wealth this year. You can still give sadaqah, voluntary charity, in any amount.',
    ar: 'لا تجب عليك الزكاة في هذا المال هذا العام. ويمكنك مع ذلك أن تتصدّق بأي مبلغ تشاء تطوعًا.',
  },
  giveSadaqah: { en: 'Give sadaqah', ar: 'تصدّق' },
  aboveTitle: { en: 'Above the nisab: zakat is due', ar: 'بلغ مالك النصاب: الزكاة واجبة' },
  totalDue: { en: 'Total zakat due', ar: 'إجمالي الزكاة الواجبة' },
  netLabel: { en: 'Net zakatable wealth', ar: 'صافي المال الزكوي' },
  nisabLabel: { en: 'Nisab (gold)', ar: 'النصاب (بالذهب)' },
  breakdownTitle: { en: 'Where it comes from', ar: 'تفصيل المبلغ' },
  wealthZakat: { en: 'Cash, investments and other assets', ar: 'النقد والاستثمارات والأصول الأخرى' },
  goldZakat: { en: 'Gold', ar: 'الذهب' },
  silverZakat: { en: 'Silver', ar: 'الفضة' },
  businessZakat: { en: 'Business inventory', ar: 'عروض التجارة' },
  agricultureZakat: { en: 'Agricultural produce', ar: 'المحاصيل الزراعية' },
  giveMyZakat: { en: 'Give my zakat', ar: 'أدِّ زكاتي' },
  formPrefilled: {
    en: 'The donation form opens with {amount} filled in and marked as zakat.',
    ar: 'يُفتح نموذج التبرع وفيه مبلغ {amount}، مسجَّلًا على أنه زكاة.',
  },

  // Nisab block
  comparedTitle: { en: 'The nisab we compare against', ar: 'النصاب الذي نقارن به' },
  checking: { en: 'Checking the latest gold and silver prices…', ar: 'جارٍ التحقق من أحدث أسعار الذهب والفضة…' },
  goldNisab: { en: 'Gold nisab', ar: 'نصاب الذهب' },
  silverNisab: { en: 'Silver nisab', ar: 'نصاب الفضة' },
  gramsShort: { en: '{grams} g', ar: '{grams} غ' },
  asOfSource: { en: 'Market price of {date} · source: {source}', ar: 'سعر السوق بتاريخ {date} · المصدر: {source}' },
  asOf: { en: 'Market price of {date}', ar: 'سعر السوق بتاريخ {date}' },
  comparedGold: {
    en: 'Your total is compared with the gold nisab: {nisab}, which is {grams} g of gold at {price} a gram.',
    ar: 'يُقارَن مجموع مالك بنصاب الذهب: {nisab}، أي {grams} غرام من الذهب بسعر {price} للغرام.',
  },
  yourPrice: {
    en: 'This uses the gold price you entered.',
    ar: 'يعتمد هذا على سعر الذهب الذي أدخلته.',
  },
  noGoldPrice: {
    en: 'We don’t have a gold price we can rely on, so there is no amount to show yet. The nisab is {gold} g of gold, or {silver} g of silver, at the market price on the day you work it out.',
    ar: 'لا نملك سعرًا موثوقًا للذهب، فلا يوجد مبلغ نعرضه بعد. والنصاب {gold} غرام من الذهب، أو {silver} غرام من الفضة، بسعر السوق في اليوم الذي تحسب فيه زكاتك.',
  },
  noFigures: {
    en: 'We couldn’t load the nisab right now. It is the value of a set weight of gold, or of silver, at the market price on the day you work it out; the nisab page gives both weights.',
    ar: 'تعذّر علينا تحميل النصاب الآن. والنصاب قيمة وزن محدد من الذهب أو من الفضة بسعر السوق في اليوم الذي تحسب فيه زكاتك، وتعرض صفحة النصاب الوزنين كليهما.',
  },
  silverAlt: {
    en: 'Many scholars use the silver nisab instead, which is much lower. Which one applies to you is a point on which scholars differ.',
    ar: 'ويعتمد كثير من العلماء نصاب الفضة بدلًا منه، وهو أدنى بكثير. وأيّ النصابين ينطبق عليك مسألة اختلف فيها العلماء.',
  },
  methodTitle: { en: 'How we work it out', ar: 'كيف نحسبها' },
  methodBody: {
    en: 'We add up what you own, subtract what you owe, and compare the result with the gold nisab. At or above it, zakat is 2.5% of the whole amount, not only of the part above the nisab.',
    ar: 'نجمع ما تملكه، ونطرح ما عليك من ديون، ونقارن الناتج بنصاب الذهب. فإن بلغه أو زاد عليه، فالزكاة 2.5% من المبلغ كله، لا من القدر الزائد على النصاب وحده.',
  },
  howWorkedOut: { en: 'How the nisab is worked out', ar: 'كيف يُحسب النصاب' },
  guidance: {
    en: 'This is guidance, not a religious ruling. For your own situation, ask a qualified scholar.',
    ar: 'هذا إرشاد عام وليس فتوى شرعية. وفي ما يخصّ حالتك، يُرجى سؤال عالم مؤهَّل.',
  },

  // Content
  howItWorks: { en: 'How the calculator works', ar: 'كيف تعمل الحاسبة' },
  howItWorksLead: {
    en: 'What it counts, the rule it applies, and where scholars differ.',
    ar: 'ما تحتسبه، والقاعدة التي تطبّقها، ومواضع اختلاف العلماء.',
  },
  coversTitle: { en: 'What this calculator covers, and what it doesn’t', ar: 'ما تشمله هذه الحاسبة وما لا تشمله' },
  coversSummary: {
    en: 'Zakat on wealth only; not zakat al-fitr or livestock tables',
    ar: 'زكاة المال فقط، دون زكاة الفطر أو جداول زكاة الأنعام',
  },
  coversP1: {
    en: 'This works out zakat al-mal: the yearly zakat on wealth you have held for a full lunar year. It adds up cash, money owed to you, shares and funds, retirement savings, gold and silver by weight, business stock, property bought to resell, agricultural produce and the value of livestock, subtracts your debts, and applies the rate to what is left.',
    ar: 'تحسب هذه الحاسبة زكاة المال: الزكاة السنوية في المال الذي حال عليه في ملكك حول قمري كامل. فهي تجمع النقد، والديون المستحقة لك، والأسهم والصناديق، ومدخرات التقاعد، والذهب والفضة بالوزن، وعروض التجارة، والعقارات المشتراة لإعادة بيعها، والمحاصيل الزراعية، وقيمة الماشية، ثم تطرح ما عليك من ديون، وتطبّق النسبة على الباقي.',
  },
  coversP2: {
    en: 'It does not cover zakat al-fitr, the amount due for each person before the Eid prayer at the end of Ramadan, and it does not apply the detailed livestock tables, which count animals by head and species rather than by value. It also cannot know which school you follow, so treat its figure as a starting point, not a verdict.',
    ar: 'ولا تشمل زكاة الفطر، وهي المقدار الواجب عن كل فرد قبل صلاة العيد في ختام رمضان، ولا تطبّق جداول زكاة الأنعام التفصيلية التي تُحسب بعدد الرؤوس ونوع الحيوان لا بالقيمة. كما أنها لا تعرف المذهب الذي تتبعه، فاعتبر الرقم الذي تعطيك إياه نقطة بداية لا حكمًا نهائيًا.',
  },
  ruleTitle: { en: 'The rule in plain language', ar: 'القاعدة بعبارة واضحة' },
  ruleSummary: { en: '2.5%, after a lunar year above the nisab', ar: '2.5% بعد حول قمري والمال بالغ النصاب' },
  ruleP1: {
    en: 'Zakat is due at 2.5% of qualifying wealth once two conditions are met. The first is time: the wealth must have been yours for a full lunar year, called a hawl, which is about 354 days, not 365. The second is amount: it must be at or above the nisab, the threshold set by the value of a fixed weight of gold or of silver.',
    ar: 'تجب الزكاة بنسبة 2.5% من المال الزكوي متى تحقق شرطان. الأول الزمن: أن يمضي على المال في ملكك حول قمري كامل، أي نحو 354 يومًا لا 365. والثاني المقدار: أن يبلغ المال النصاب أو يزيد عليه، وهو الحدّ المقدَّر بقيمة وزن محدد من الذهب أو من الفضة.',
  },
  ruleP2: {
    en: 'At or above the threshold, the 2.5% applies to the whole of that wealth, not only to the part above the line. Below it, no zakat is due this year.',
    ar: 'فإذا بلغ المال النصاب أو تجاوزه وجبت نسبة 2.5% في المال كله، لا في القدر الزائد على النصاب وحده. وإن كان دونه فلا زكاة عليك هذا العام.',
  },
  countsTitle: { en: 'What counts, and what doesn’t', ar: 'ما يدخل في الحساب وما لا يدخل' },
  countsSummary: {
    en: 'Cash, gold, shares, business stock; not your home or car',
    ar: 'النقد والذهب والأسهم وعروض التجارة؛ لا بيتك ولا سيارتك',
  },
  countsP1: {
    en: 'Zakatable wealth is, broadly, wealth that grows or is kept as savings: cash, bank balances, money owed to you, gold and silver in any form, shares, retirement balances you can access, goods held for sale, and property bought to resell. What you keep for your own use is not counted: your home, your car, your furniture, your clothes and the tools of your trade.',
    ar: 'المال الزكوي في الجملة هو المال النامي أو المدّخر: النقد، والمدخرات، والديون المستحقة لك، والذهب والفضة بأي شكل كانا، والأسهم، وأرصدة التقاعد التي يمكنك التصرف فيها، والبضائع المعدّة للبيع، والعقارات المشتراة لإعادة بيعها. أما ما تقتنيه لاستعمالك الشخصي فلا يُحتسب: بيتك، وسيارتك، وأثاثك، وثيابك، وأدوات حرفتك.',
  },
  countsStrong: { en: 'Debts are where scholars differ.', ar: 'والديون هي موضع الخلاف بين العلماء.' },
  countsP2: {
    en: ' Many hold that debts due now, such as this month’s rent or an overdue bill, come off your zakatable wealth before the rate is applied. Others hold that a long-term debt such as a mortgage is not deducted in full, since setting a twenty-year debt against a single year’s wealth would take almost everyone out of zakat; they deduct only the installments due within the year. Both positions are held by serious scholars. This page does not choose between them: the calculator subtracts whatever you enter in step 2, so that choice is yours.',
    ar: ' فكثير منهم يرون أن الديون الحالّة، كإيجار هذا الشهر أو فاتورة متأخرة، تُطرح من المال الزكوي قبل تطبيق النسبة. ويرى آخرون أن الدين طويل الأجل كالرهن العقاري لا يُطرح كاملًا، لأن مقابلة دين يمتد عشرين عامًا بمال عام واحد تُخرج أكثر الناس من الزكاة، وإنما يُطرح منه ما يحلّ من أقساط خلال العام. وكلا القولين قال به علماء معتبرون. ولا تختار هذه الصفحة بينهما: فالحاسبة تطرح ما تُدخله في الخطوة 2، والقرار في ذلك لك.',
  },
  nisabUsesTitle: { en: 'The nisab this calculator uses', ar: 'النصاب الذي تعتمده هذه الحاسبة' },
  nisabUsesSummary: { en: 'The gold threshold; the silver one is lower', ar: 'نصاب الذهب؛ ونصاب الفضة أدنى منه' },
  nisabUsesP1: {
    en: 'The nisab your total is measured against is shown in the result panel, with the date of the price behind it. We show a dollar amount only while that price is recent enough for us to stand behind; when it isn’t, the price fields stay empty and the method is shown instead.',
    ar: 'يظهر النصاب الذي يُقاس عليه مجموع مالك في خانة النتيجة، مع تاريخ السعر الذي بُني عليه. ولا نعرض مبلغًا بالدولار إلا ما دام ذلك السعر حديثًا بما يكفي لنطمئن إليه؛ فإن لم يكن كذلك بقيت خانات الأسعار فارغة وعُرضت طريقة الحساب بدلًا منه.',
  },
  nisabUsesBefore: {
    en: 'This calculator uses the gold threshold, {gold}. The silver threshold, {silver}, is much lower, so it brings more people into zakat, and many scholars prefer it for that reason. The ',
    ar: 'تعتمد هذه الحاسبة نصاب الذهب، وهو {gold}. أما نصاب الفضة، وهو {silver}، فأدنى منه بكثير، فيُدخل في الزكاة عددًا أكبر من الناس، ولذلك يرجّحه كثير من العلماء. وتعرض ',
  },
  nisabPage: { en: 'nisab page', ar: 'صفحة النصاب' },
  nisabUsesAfter: {
    en: ' explains both, along with the different weight conventions, and shows the current figures.',
    ar: ' القولين كليهما، مع تقديرات الأوزان المختلفة، والأرقام الحالية.',
  },
  exampleTitle: { en: 'A worked example', ar: 'مثال تطبيقي' },
  exampleSummary: { en: '$10,000 in savings, with $2,000 owed', ar: 'مدخرات قدرها {savings}، وعليك دين قدره {debt}' },
  exampleNote: {
    en: 'Illustrative only. These round numbers are made up to show the arithmetic; they are not market data. Use the dated nisab in the result panel.',
    ar: 'للتوضيح فقط. الأرقام أدناه مفترضة لبيان طريقة الحساب، وليست أسعارًا من السوق. اعتمد النصاب المؤرّخ الظاهر في خانة النتيجة.',
  },
  exampleP1: {
    en: 'Suppose you have held $10,000 in savings for a full lunar year and owe $2,000 that is due now. On the view that debts due now are deducted, your net zakatable wealth is $8,000. If that is above the nisab that day, zakat is due: 2.5% of $8,000 is $200.',
    ar: 'لنفترض أن لديك مدخرات قدرها {savings} مضى عليها في ملكك حول قمري كامل، وعليك دين حالّ قدره {debt}. فعلى القول بطرح الديون الحالّة، يكون صافي مالك الزكوي {net}. فإن كان ذلك فوق النصاب في ذلك اليوم وجبت الزكاة: وربع العشر (2.5%) من {net} يساوي {due}.',
  },
  exampleP2: {
    en: 'On the other view, that a long-term debt is not set against a single year’s wealth, the base would be $10,000 and the amount due $250. That $50 difference is why it is worth asking someone qualified which treatment applies to you.',
    ar: 'أما على القول الآخر في هذا الدين البالغ {debt}، وهو أن الدين طويل الأجل لا يُقابَل بمال عام واحد، فيكون وعاء الزكاة {savings} والمقدار الواجب {due2}. وهذا الفرق البالغ {gap} هو ما يجعل سؤال أهل العلم عن الحكم الذي ينطبق عليك جديرًا بالعناية.',
  },
  zakatExplained: { en: 'Zakat explained, from the beginning', ar: 'شرح الزكاة من البداية' },
  faqTitle: { en: 'Common questions', ar: 'أسئلة شائعة' },

  // FAQ
  faq1Q: { en: 'How much zakat do I pay?', ar: 'كم أدفع من الزكاة؟' },
  faq1A: {
    en: 'The rate for zakat al-mal is 2.5% of the qualifying wealth you have held for a full lunar year, and it applies to the whole of that wealth, not only to the part above the threshold. In numbers: your net qualifying total multiplied by 0.025. Produce from the land is treated differently, at 5% or 10% depending on how the crop was irrigated, and livestock is counted by head against its own tables rather than by value.',
    ar: 'مقدار زكاة المال ربع العشر (2.5%) من المال الزكوي الذي حال عليه في ملكك حول قمري كامل، ويجب في المال كله لا في القدر الزائد على النصاب وحده. والحساب بسيط: صافي مالك الزكوي مضروبًا في 0.025. أما ما تخرجه الأرض من زروع فله حكم مختلف، فزكاته 5% أو 10% بحسب طريقة سقيه، وأما الأنعام فتُحسب بعدد الرؤوس وفق جداولها الخاصة لا بقيمتها.',
  },
  faq2Q: { en: 'What counts as zakatable wealth?', ar: 'ما المال الذي تجب فيه الزكاة؟' },
  faq2A: {
    en: 'Broadly, wealth that grows or is kept as savings: cash, money you have lent and expect back, gold and silver in any form, shares and funds, retirement balances you can access, stock held for sale, and property bought to resell. Personal belongings are not counted, and neither is the home you live in, the car you drive or the tools you work with.',
    ar: 'هو في الجملة المال النامي أو المدّخر: النقد، والمال الذي أقرضته وتنتظر استرداده، والذهب والفضة بأي شكل كانا، والأسهم والصناديق، وأرصدة التقاعد التي يمكنك التصرف فيها، والبضائع المعدّة للبيع، والعقارات المشتراة لإعادة بيعها. أما المقتنيات الشخصية فلا تُحتسب، ولا البيت الذي تسكنه، ولا السيارة التي تركبها، ولا الأدوات التي تعمل بها.',
  },
  faq3Q: { en: 'Do I subtract my debts before calculating zakat?', ar: 'هل أطرح ديوني قبل حساب الزكاة؟' },
  faq3A: {
    en: 'Scholars differ on this, and the difference is real. Many hold that debts due now, such as this month’s rent or an overdue bill, come off your zakatable wealth before the 2.5% is applied. Others hold that a long-term debt such as a mortgage is not deducted in full, since setting a twenty-year debt against a single year’s wealth would take almost everyone out of zakat; they deduct only the installments due within the year. We don’t rule between them; ask a scholar you trust.',
    ar: 'اختلف العلماء في ذلك، والخلاف حقيقي. فكثير منهم يرون أن الديون الحالّة، كإيجار هذا الشهر أو فاتورة متأخرة، تُطرح من المال الزكوي قبل تطبيق نسبة 2.5%. ويرى آخرون أن الدين طويل الأجل كالرهن العقاري لا يُطرح كاملًا، لأن مقابلة دين يمتد عشرين عامًا بمال عام واحد تُخرج أكثر الناس من الزكاة، وإنما تُطرح الأقساط المستحقة خلال العام. ونحن لا نرجّح بين القولين، فاسأل عالمًا تثق به.',
  },
  faq4Q: { en: 'Does zakat apply to my house or my car?', ar: 'هل تجب الزكاة في بيتي أو سيارتي؟' },
  faq4A: {
    en: 'Not if they are for your own use. The home you live in, the car you drive, your furniture and your clothes are personal necessities, and the common position is that no zakat is due on them however much they are worth. It changes when the same kind of asset is held for profit: a second property bought to resell is trading stock and is zakatable at its value, and scholars differ on how a building held to rent out should be treated.',
    ar: 'لا، ما دامت لاستعمالك الشخصي. فالبيت الذي تسكنه، والسيارة التي تركبها، وأثاثك، وثيابك من الحاجات الأصلية، والقول المشهور أنه لا زكاة فيها مهما بلغت قيمتها. ويختلف الأمر إذا اقتُني المال نفسه بقصد الربح: فالعقار الثاني المشترى لإعادة بيعه من عروض التجارة وتجب الزكاة في قيمته، واختلف العلماء في حكم المبنى المعدّ للإيجار.',
  },
  faq5Q: { en: 'When is zakat due?', ar: 'متى تجب الزكاة؟' },
  faq5A: {
    en: 'Zakat is due once a full lunar year (a hawl, roughly 354 days) has passed over wealth that has stayed at or above the nisab. The date is personal to you: the anniversary of the day your wealth first reached the threshold, not a fixed date in the calendar. Many people set that anniversary in Ramadan so it is easy to remember, and paying early is widely accepted.',
    ar: 'تجب الزكاة متى مضى حول قمري كامل، أي نحو 354 يومًا، على مال بقي بالغًا النصاب أو زائدًا عليه. وموعدها خاص بك: فهو اليوم الذي يوافق، في كل عام قمري، يومَ بلوغ مالك النصاب أول مرة، لا تاريخ ثابت في التقويم. ويجعل كثير من الناس هذا الموعد في رمضان ليسهل تذكّره، وتعجيل الزكاة مقبول على نطاق واسع.',
  },
  faq6Q: { en: 'What if my wealth went up and down during the year?', ar: 'ماذا لو ارتفع مالي وانخفض خلال العام؟' },
  faq6A: {
    en: 'Ups and downs during the year do not break the hawl, as long as your wealth did not fall below the nisab. The approach usually taught is to compare with the threshold at the start and the end of the year, ignore the peaks and dips in between, and pay 2.5% of what you actually hold on your anniversary. If your wealth did drop below the nisab and later rose above it again, many scholars hold that a new lunar year begins from the day it crossed back.',
    ar: 'تقلّب المال خلال العام لا يقطع الحول ما دام لم ينزل عن النصاب. والطريقة التي تُدرَّس عادةً أن يُقارَن المال بالنصاب في أول الحول وآخره، دون التفات إلى ما بينهما من ارتفاع وانخفاض، ثم تُخرج 2.5% مما تملكه فعلًا في يوم وجوب زكاتك. أما إن نزل مالك عن النصاب ثم عاد فارتفع فوقه، فكثير من العلماء يرون أن حولًا جديدًا يبدأ من يوم عودته إلى النصاب.',
  },

  // Structured data
  webAppDescription: {
    en: 'A free zakat calculator that adds up your cash, gold, silver, investments and business assets, compares them with the current nisab, and works out the 2.5% due.',
    ar: 'حاسبة زكاة مجانية تجمع نقدك وذهبك وفضتك واستثماراتك وأصول تجارتك، وتقارنها بالنصاب الحالي، وتحسب الـ2.5% الواجبة.',
  },
  howToName: { en: 'How to calculate your zakat', ar: 'كيف تحسب زكاتك' },
  howToDescription: {
    en: 'Four steps from your assets to the amount of zakat due, using the current nisab.',
    ar: 'أربع خطوات من أصولك إلى مقدار الزكاة الواجبة، باستخدام النصاب الحالي.',
  },
  step1Name: { en: 'Add up your zakatable assets', ar: 'اجمع أصولك الزكوية' },
  step1Text: {
    en: 'Cash, savings, gold, silver, investments held for resale, and business stock.',
    ar: 'النقد، والمدخرات، والذهب، والفضة، والاستثمارات المقتناة لإعادة البيع، وعروض التجارة.',
  },
  step2Name: { en: 'Subtract what you owe', ar: 'اطرح ما عليك' },
  step2Text: { en: 'Debts that are due now.', ar: 'الديون الحالّة المستحقة.' },
  step3Name: { en: 'Compare the total with the nisab', ar: 'قارن المجموع بالنصاب' },
  step4Name: { en: 'Pay 2.5% if you are at or above it', ar: 'أخرج 2.5% إن بلغت النصاب أو تجاوزته' },
  step4Text: { en: 'If you are below it, no zakat is due this year.', ar: 'وإن كنت دونه فلا زكاة عليك هذا العام.' },
})

/**
 * The price fields are `<input type="number" step="0.01">`, and the snapshot
 * carries four decimals. A value like 95.1234 is a stepMismatch, so the browser
 * refuses to submit the form and the handler never runs, on the one path that
 * only exists when we *do* hold a live price. Rounding to cents rather than
 * loosening the step keeps the field validating what it is there to validate.
 */
const toCents = (price: number) => Math.round(price * 100) / 100

/** "https://api.metals.dev/v1/latest" reads better as "metals.dev". */
const sourceLabel = (source: string) => {
  try {
    return new URL(source).hostname.replace(/^(api|www)\./, '')
  } catch {
    return source
  }
}

const PROSE = 'text-gray-700 leading-relaxed'

type FieldDef = {
  name: keyof ZakatCalculation
  label: Message
  unit: 'usd' | 'grams'
  help?: Message
  placeholder?: string
}

const StepBadge = ({ n }: { n: string }) => (
  <span
    aria-hidden="true"
    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-900 text-sm font-semibold text-white"
  >
    {n}
  </span>
)

const ZakatCalculator = () => {
  const t = useT()
  const locale = useLocale()
  const fmt = useFormat()
  const [result, setResult] = useState<ZakatResult | null>(null)
  const [isCalculating, setIsCalculating] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [nisab, setNisab] = useState<NisabData | null>(null)
  const [nisabLoaded, setNisabLoaded] = useState(false)
  const [openHelp, setOpenHelp] = useState<string | null>(null)
  const resultRef = useRef<HTMLElement>(null)

  const usd = (n: number) => fmt.money(Math.round(n * 100), { decimals: true })
  const usdWhole = (n: number) => fmt.money(Math.round(n) * 100)
  const num = (n: number | null) => (n === null ? null : fmt.number(n))
  const step = (n: number) => fmt.number(n)

  // No price defaults. A field we cannot fill honestly starts empty.
  const { register, handleSubmit, watch, reset, setValue } = useForm<ZakatCalculation>({
    defaultValues: {
      liabilities: 0,
      cash: 0,
      receivables: 0,
      stocks: 0,
      retirement: 0,
      gold_weight: 0,
      silver_weight: 0,
      business_goods: 0,
      agriculture_value: 0,
      investment_property: 0,
      other_valuables: 0,
      livestock: 0,
      other_assets: 0,
    },
  })

  useEffect(() => {
    let cancelled = false
    void fetchNisab().then((snapshot) => {
      if (cancelled) return
      setNisab(snapshot)
      setNisabLoaded(true)
      // Seed the price inputs only from a figure we can vouch for.
      if (hasUsableFigure(snapshot) && snapshot) {
        setValue('gold_price_per_gram', toCents(snapshot.gold_price_per_gram_usd as number))
        setValue('silver_price_per_gram', toCents(snapshot.silver_price_per_gram_usd as number))
      }
    })
    return () => {
      cancelled = true
    }
  }, [setValue])

  // The single gate on printing money this page sources itself.
  const showFigure = nisabLoaded && hasUsableFigure(nisab)

  const goldPrice = watch('gold_price_per_gram')
  const hasGoldPrice = typeof goldPrice === 'number' && Number.isFinite(goldPrice) && goldPrice > 0

  // The weights come from the /api/nisab snapshot, the one definition of them;
  // they survive staleness, because the method never expires. Only an
  // unreachable endpoint leaves us without them, and then the page says the
  // method in words rather than falling back on a constant of its own.
  const goldGrams = nisab?.gold_grams ?? null
  const silverGrams = nisab?.silver_grams ?? null
  const currentNisab = hasGoldPrice && goldGrams !== null ? goldGrams * goldPrice : null
  const livePrice = nisab?.gold_price_per_gram_usd != null ? toCents(nisab.gold_price_per_gram_usd) : null
  const usingLivePrice = showFigure && hasGoldPrice && goldPrice === livePrice

  const year = currentYear()
  const asOfDate = fmt.date(nisab?.as_of ?? null, 'long')

  const goldGramsText = goldGrams !== null ? t(M.goldGramsText, { grams: num(goldGrams) }) : t(M.goldGramsWords)
  const silverGramsText = silverGrams !== null ? t(M.silverGramsText, { grams: num(silverGrams) }) : t(M.silverGramsWords)
  const massSentence =
    goldGrams !== null && silverGrams !== null
      ? t(M.massSentence, { gold: num(goldGrams), silver: num(silverGrams) })
      : t(M.massSentenceWords)

  const reseedPrices = () => {
    if (hasUsableFigure(nisab) && nisab) {
      setValue('gold_price_per_gram', toCents(nisab.gold_price_per_gram_usd as number))
      setValue('silver_price_per_gram', toCents(nisab.silver_price_per_gram_usd as number))
    }
  }

  const onSubmit = async (data: ZakatCalculation) => {
    setSubmitError(null)

    // An empty price field is not a price of zero. Holding metal but sending a
    // blank price would silently drop it out of the total.
    const missingGoldPrice = data.gold_weight > 0 && !(data.gold_price_per_gram > 0)
    const missingSilverPrice = data.silver_weight > 0 && !(data.silver_price_per_gram > 0)
    if (missingGoldPrice || missingSilverPrice) {
      setSubmitError(t(M.missingPrice))
      return
    }

    // Blank number inputs read back as NaN; send zero rather than null.
    const payload: ZakatCalculation = { ...data }
    ;(Object.keys(payload) as (keyof ZakatCalculation)[]).forEach((key) => {
      if (!Number.isFinite(payload[key])) payload[key] = 0
    })

    setIsCalculating(true)
    try {
      const calculationResult = await donationsAPI.calculateZakat(payload)
      setResult(calculationResult)
      // On a phone the result panel sits below the form: bring it into view.
      if (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 1023px)').matches) {
        requestAnimationFrame(() => {
          resultRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
          resultRef.current?.focus?.({ preventScroll: true })
        })
      }
    } catch (error: any) {
      const detail = error?.response?.data?.detail
      if (Array.isArray(detail)) {
        setSubmitError(t(M.nonNegative))
      } else {
        setSubmitError(detail || t(M.calcFailed))
      }
    } finally {
      setIsCalculating(false)
    }
  }

  const priceHint = t(M.priceHint)

  // Assets first, then what you owe: the order people think in. Field names
  // are the API contract and are unchanged.
  const assetGroups: { title: Message; note?: string | null; fields: FieldDef[] }[] = [
    {
      title: M.secCash,
      fields: [
        { name: 'cash', label: M.fCash, unit: 'usd' },
        { name: 'receivables', label: M.fReceivables, unit: 'usd', help: M.hReceivables },
        { name: 'stocks', label: M.fStocks, unit: 'usd', help: M.hStocks },
        { name: 'retirement', label: M.fRetirement, unit: 'usd', help: M.hRetirement },
      ],
    },
    {
      title: M.secMetals,
      note: !nisabLoaded ? null : showFigure ? t(M.metalsLive) : t(M.metalsNote),
      fields: [
        { name: 'gold_weight', label: M.fGoldWeight, unit: 'grams', help: M.hGoldWeight },
        { name: 'gold_price_per_gram', label: M.fGoldPrice, unit: 'usd', placeholder: showFigure ? undefined : priceHint },
        { name: 'silver_weight', label: M.fSilverWeight, unit: 'grams' },
        { name: 'silver_price_per_gram', label: M.fSilverPrice, unit: 'usd', placeholder: showFigure ? undefined : priceHint },
      ],
    },
    {
      title: M.secBusiness,
      fields: [
        { name: 'business_goods', label: M.fBusinessGoods, unit: 'usd' },
        { name: 'agriculture_value', label: M.fAgriculture, unit: 'usd' },
        { name: 'investment_property', label: M.fInvestmentProperty, unit: 'usd', help: M.hInvestmentProperty },
        { name: 'livestock', label: M.fLivestock, unit: 'usd' },
      ],
    },
    {
      title: M.secOther,
      fields: [
        { name: 'other_valuables', label: M.fOtherValuables, unit: 'usd' },
        { name: 'other_assets', label: M.fOtherAssets, unit: 'usd' },
      ],
    },
  ]

  const renderField = (field: FieldDef) => {
    const id = `zakat-${field.name}`
    const helpId = `${id}-help`
    const helpOpen = openHelp === field.name
    const label = t(field.label)
    return (
      <div key={field.name}>
        <div className="flex min-h-[1.75rem] items-center justify-between gap-2">
          <label htmlFor={id} className="label mb-0">
            {label}
          </label>
          {field.help && (
            <button
              type="button"
              aria-expanded={helpOpen}
              aria-controls={helpId}
              onClick={() => setOpenHelp(helpOpen ? null : field.name)}
              className="-my-2 -me-2.5 inline-flex h-11 w-11 items-center justify-center rounded-full text-gray-500 hover:bg-sand-100 hover:text-primary-800"
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">{t(M.helpFor, { label })}</span>
            </button>
          )}
        </div>
        <div className="relative mt-1.5">
          <div className="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3.5">
            <span className="text-sm text-gray-500">{field.unit === 'usd' ? '$' : t(M.unitGrams)}</span>
          </div>
          <input
            id={id}
            type="number"
            step="0.01"
            min="0"
            placeholder={field.placeholder ?? (field.unit === 'usd' ? '0.00' : '0')}
            aria-describedby={field.help && helpOpen ? helpId : undefined}
            {...register(field.name, { valueAsNumber: true, min: 0 })}
            className="input-field ps-8"
          />
        </div>
        {field.help && (
          <p id={helpId} hidden={!helpOpen} className="help-text">
            {t(field.help)}
          </p>
        )}
      </div>
    )
  }

  const showDonateButton = result && result.meets_nisab === true && result.total >= 1

  /**
   * The gate on printing a threshold beside a result. A result is gated on its
   * own field, because the threshold there may rest on a price the user typed.
   * What it can never rest on is a price nobody supplied: the backend returns a
   * null threshold and a null verdict for that, and the panel states the method
   * rather than an invented number.
   */
  const resultThreshold = result != null && result.nisab_threshold != null ? result.nisab_threshold : null

  const faqs = [
    { question: t(M.faq1Q), answer: t(M.faq1A) },
    { question: t(M.faq2Q), answer: t(M.faq2A) },
    { question: t(M.faq3Q), answer: t(M.faq3A) },
    { question: t(M.faq4Q), answer: t(M.faq4A) },
    { question: t(M.faq5Q), answer: t(M.faq5A) },
    { question: t(M.faq6Q), answer: t(M.faq6A) },
  ]

  const prefix = LOCALES[locale].prefix
  const jsonLd = [
    getBreadcrumbJsonLd([
      { name: t(C.home), path: prefix || '/' },
      { name: t(C.zakat), path: `${prefix}/zakat-education` },
      { name: t(C.zakatCalculator), path: `${prefix}/zakat-calculator` },
    ]),
    getFaqJsonLd(faqs),
    getWebApplicationJsonLd({
      name: t(C.zakatCalculator),
      description: t(M.webAppDescription),
      path: `${prefix}/zakat-calculator`,
    }),
    getHowToJsonLd({
      name: t(M.howToName),
      description: t(M.howToDescription),
      steps: [
        { name: t(M.step1Name), text: t(M.step1Text) },
        { name: t(M.step2Name), text: t(M.step2Text) },
        { name: t(M.step3Name), text: massSentence },
        { name: t(M.step4Name), text: t(M.step4Text) },
      ],
    }),
  ]

  const title = t(M.title, { year })

  // The made-up round numbers of the worked example. English prints them as
  // written in its message; Arabic formats the same figures.
  const exampleVars = {
    savings: fmt.money(1000000),
    debt: fmt.money(200000),
    net: fmt.money(800000),
    due: fmt.money(20000),
    due2: fmt.money(25000),
    gap: fmt.money(5000),
  }

  const breakdown: { label: Message; value: number }[] = result
    ? [
        { label: M.wealthZakat, value: result.wealth },
        { label: M.goldZakat, value: result.gold },
        { label: M.silverZakat, value: result.silver },
        { label: M.businessZakat, value: result.business_goods },
        { label: M.agricultureZakat, value: result.agriculture },
      ].filter((row) => row.value > 0)
    : []

  const row = (label: string, value: string) => (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className="text-gray-600">{label}</dt>
      <dd className="font-semibold text-gray-900 tabular-nums">{value}</dd>
    </div>
  )

  return (
    <div className="bg-white">
      <SEOHead title={title} description={t(M.seoDescription)} canonicalPath="/zakat-calculator" jsonLd={jsonLd} />

      <PageHeader
        title={title}
        crumbs={[{ to: '/zakat-education', label: t(C.zakat) }]}
        crumbLabel={t(C.zakatCalculator)}
        description={t(M.lead)}
      />

      <div className="section-container py-10 sm:py-14">
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_24rem] xl:gap-12">
          {/* Steps 1 and 2 */}
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            <section className="card sm:p-8" aria-labelledby="zakat-step-own">
              <div className="flex items-start gap-3">
                <StepBadge n={step(1)} />
                <div>
                  <p className="text-xs font-medium text-gray-500">{t(M.stepOf, { n: step(1) })}</p>
                  <h2 id="zakat-step-own" className="text-2xl font-semibold text-primary-950">{t(M.step1Title)}</h2>
                  <p className="mt-1 text-sm text-gray-600">{t(M.step1Lead)}</p>
                </div>
              </div>

              {assetGroups.map((group) => (
                <fieldset key={group.title.en} className="mt-8 border-t border-gray-100 pt-6">
                  <legend className="float-start w-full font-heading text-lg font-semibold text-gray-900">
                    {t(group.title)}
                  </legend>
                  {group.note && (
                    <div className={`${showFigure ? 'alert-info' : 'alert-warning'} clear-both mt-3 w-full`}>
                      {showFigure ? (
                        <Info className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                      ) : (
                        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
                      )}
                      <p>{group.note}</p>
                    </div>
                  )}
                  <div className="clear-both grid grid-cols-1 gap-x-6 gap-y-5 pt-4 sm:grid-cols-2">
                    {group.fields.map(renderField)}
                  </div>
                </fieldset>
              ))}
            </section>

            <section className="card sm:p-8" aria-labelledby="zakat-step-owe">
              <div className="flex items-start gap-3">
                <StepBadge n={step(2)} />
                <div>
                  <p className="text-xs font-medium text-gray-500">{t(M.stepOf, { n: step(2) })}</p>
                  <h2 id="zakat-step-owe" className="text-2xl font-semibold text-primary-950">{t(M.step2Title)}</h2>
                  <p className="mt-1 text-sm text-gray-600">{t(M.step2Lead)}</p>
                </div>
              </div>
              <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
                {renderField({ name: 'liabilities', label: M.fLiabilities, unit: 'usd' })}
              </div>
              <Disclosure className="mt-5" title={t(M.whichDebts)}>
                <p className={PROSE}>{t(M.hLiabilities)}</p>
              </Disclosure>
            </section>

            {submitError && (
              <div className="alert-error" role="alert">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <button type="submit" disabled={isCalculating} className="btn-primary btn-lg gap-2 sm:min-w-[16rem]">
                {isCalculating ? (
                  <>
                    <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
                    {t(M.calculating)}
                  </>
                ) : (
                  <>
                    <Calculator className="h-5 w-5" aria-hidden="true" />
                    {t(M.calculateZakat)}
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  reset()
                  reseedPrices()
                  setResult(null)
                  setSubmitError(null)
                  setOpenHelp(null)
                }}
                className="btn-ghost gap-2"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                {t(M.startOver)}
              </button>
            </div>
          </form>

          {/* Step 3: the result, in view while you type (desktop). */}
          <aside className="space-y-4 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:pb-2">
            <section
              ref={resultRef}
              tabIndex={-1}
              aria-labelledby="zakat-result-heading"
              className="scroll-mt-24 overflow-hidden rounded-2xl border border-gray-200/80 bg-white shadow-[0_12px_32px_-16px_rgba(14,18,50,0.25)]"
            >
              <div className="flex items-center gap-3 border-b border-gray-100 px-6 py-4">
                <StepBadge n={step(3)} />
                <h2 id="zakat-result-heading" className="text-xl font-semibold text-primary-950">{t(M.step3Title)}</h2>
              </div>

              <div className="px-6 py-5" aria-live="polite">
                {!result && (
                  <div className="flex items-start gap-3 text-sm text-gray-600">
                    <Scale className="mt-0.5 h-5 w-5 shrink-0 text-primary-700" aria-hidden="true" />
                    <div>
                      <p className="font-semibold text-gray-900">{t(M.emptyTitle)}</p>
                      <p className="mt-1">{t(M.emptyBody)}</p>
                    </div>
                  </div>
                )}

                {result && resultThreshold === null && (
                  <div className="space-y-3">
                    <div className="alert-warning">
                      <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
                      <div>
                        <p className="mb-1 font-semibold">{t(M.noThresholdTitle)}</p>
                        <p>{t(M.noThresholdBody)}</p>
                      </div>
                    </div>
                    <dl className="divide-y divide-gray-100 text-sm">
                      {row(t(M.netLabel), usd(result.net_zakatable))}
                      {row(t(M.totalDue), usd(result.total))}
                    </dl>
                    <p className="text-sm text-gray-600">{t(M.nisabIs, { gold: goldGramsText, silver: silverGramsText })}</p>
                  </div>
                )}

                {result && resultThreshold !== null && !result.meets_nisab && (
                  <div className="space-y-4">
                    <p className="flex items-start gap-2 font-semibold text-gray-900">
                      <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
                      {t(M.belowTitle)}
                    </p>
                    <dl className="divide-y divide-gray-100 text-sm">
                      {row(t(M.netLabel), usd(result.net_zakatable))}
                      {row(t(M.nisabLabel), usd(resultThreshold))}
                      {/* Always stated, even when it is $0: the result never leaves the donor guessing. */}
                      {row(t(M.totalDue), usd(result.total))}
                    </dl>
                    <p className="text-sm text-gray-600">{t(M.belowBody)}</p>
                    <Link to="/donate" className="btn-secondary w-full gap-2">
                      {t(M.giveSadaqah)}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                )}

                {result && resultThreshold !== null && result.meets_nisab && (
                  <div className="space-y-4">
                    <p className="flex items-start gap-2 font-semibold text-accent-800">
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                      {t(M.aboveTitle)}
                    </p>
                    <div className="rounded-xl bg-sand-50 px-4 py-4 ring-1 ring-sand-200">
                      <p className="text-sm font-medium text-gray-600">{t(M.totalDue)}</p>
                      <p className="mt-1 font-heading text-4xl font-semibold text-primary-950 tabular-nums">{usd(result.total)}</p>
                    </div>
                    <dl className="divide-y divide-gray-100 text-sm">
                      {row(t(M.netLabel), usd(result.net_zakatable))}
                      {row(t(M.nisabLabel), usd(resultThreshold))}
                    </dl>
                    {breakdown.length > 1 && (
                      <div>
                        <p className="text-xs font-semibold text-gray-500">{t(M.breakdownTitle)}</p>
                        <dl className="mt-1 divide-y divide-gray-100 text-sm">
                          {breakdown.map((item) => (
                            <div key={item.label.en}>{row(t(item.label), usd(item.value))}</div>
                          ))}
                        </dl>
                      </div>
                    )}
                    {showDonateButton && (
                      <>
                        <Link to={`/donate?zakat_amount=${result.total.toFixed(2)}`} className="btn-primary btn-lg w-full gap-2">
                          {t(M.giveMyZakat)}
                          <ArrowRight className="h-5 w-5" aria-hidden="true" />
                        </Link>
                        <p className="text-center text-xs text-gray-500">{t(M.formPrefilled, { amount: usd(result.total) })}</p>
                      </>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* What the total is measured against: never implicit. */}
            <section className="card-tinted p-5 text-sm" aria-labelledby="zakat-nisab-heading">
              <h2 id="zakat-nisab-heading" className="font-heading text-lg font-semibold text-primary-950">
                {t(M.comparedTitle)}
              </h2>

              {!nisabLoaded && <p className="mt-2 text-gray-700">{t(M.checking)}</p>}

              {nisabLoaded && (
                <div className="mt-3 space-y-3 text-gray-700">
                  {showFigure && nisab && (
                    <>
                      <dl className="grid grid-cols-2 gap-3">
                        <div className="rounded-xl bg-white p-3 ring-1 ring-sand-200">
                          <dt className="text-xs text-gray-600">{t(M.goldNisab)}</dt>
                          <dd className="mt-0.5 text-lg font-semibold text-gray-900 tabular-nums">{usdWhole(nisab.nisab_gold_usd as number)}</dd>
                          <dd className="text-xs text-gray-500">{t(M.gramsShort, { grams: num(nisab.gold_grams) })}</dd>
                        </div>
                        <div className="rounded-xl bg-white p-3 ring-1 ring-sand-200">
                          <dt className="text-xs text-gray-600">{t(M.silverNisab)}</dt>
                          <dd className="mt-0.5 text-lg font-semibold text-gray-900 tabular-nums">{usdWhole(nisab.nisab_silver_usd as number)}</dd>
                          <dd className="text-xs text-gray-500">{t(M.gramsShort, { grams: num(nisab.silver_grams) })}</dd>
                        </div>
                      </dl>
                      <p className="text-xs text-gray-600">
                        {nisab.source
                          ? t(M.asOfSource, { date: asOfDate, source: sourceLabel(nisab.source) })
                          : t(M.asOf, { date: asOfDate })}
                      </p>
                    </>
                  )}

                  {currentNisab !== null ? (
                    <p>
                      {t(M.comparedGold, { nisab: usd(currentNisab), grams: num(goldGrams), price: usd(goldPrice) })}
                      {!usingLivePrice && <> {t(M.yourPrice)}</>}
                    </p>
                  ) : goldGrams !== null ? (
                    <p>{t(M.noGoldPrice, { gold: num(goldGrams), silver: num(silverGrams) })}</p>
                  ) : (
                    <p>{t(M.noFigures)}</p>
                  )}

                  {showFigure && <p>{t(M.silverAlt)}</p>}

                  <Disclosure variant="plain" title={t(M.methodTitle)} className="border-t border-sand-200">
                    <p>{t(M.methodBody)}</p>
                  </Disclosure>

                  <Link to="/nisab" className="link inline-flex items-center gap-1.5">
                    {t(M.howWorkedOut)}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              )}

              <p className="mt-4 flex items-start gap-2 border-t border-sand-200 pt-4 text-xs text-gray-600">
                <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                {t(M.guidance)}
              </p>
            </section>
          </aside>
        </div>
      </div>

      {/* The content. It states what is agreed, names what is not, and rules
          on nothing. Folded; the text stays in the DOM (and the FAQ schema). */}
      <div className="section-alt">
        <div className="section-container">
          <div className="max-w-3xl space-y-14">
            <section aria-labelledby="zakat-how-it-works" className="space-y-3">
              <h2 id="zakat-how-it-works" className="section-title">{t(M.howItWorks)}</h2>
              <p className="section-lead !mt-1 pb-3">{t(M.howItWorksLead)}</p>

              <Disclosure title={t(M.coversTitle)} summary={t(M.coversSummary)}>
                <p className={PROSE}>{t(M.coversP1)}</p>
                <p className={PROSE}>{t(M.coversP2)}</p>
              </Disclosure>

              <Disclosure title={t(M.ruleTitle)} summary={t(M.ruleSummary)}>
                <p className={PROSE}>{t(M.ruleP1)}</p>
                <p className={PROSE}>{t(M.ruleP2)}</p>
              </Disclosure>

              <Disclosure title={t(M.countsTitle)} summary={t(M.countsSummary)}>
                <p className={PROSE}>{t(M.countsP1)}</p>
                <p className={PROSE}>
                  <strong>{t(M.countsStrong)}</strong>
                  {t(M.countsP2)}
                </p>
              </Disclosure>

              <Disclosure title={t(M.nisabUsesTitle)} summary={t(M.nisabUsesSummary)}>
                <p className={PROSE}>{t(M.nisabUsesP1)}</p>
                <p className={PROSE}>
                  {t(M.nisabUsesBefore, { gold: goldGramsText, silver: silverGramsText })}
                  <Link to="/nisab" className="link">
                    {t(M.nisabPage)}
                  </Link>
                  {t(M.nisabUsesAfter)}
                </p>
              </Disclosure>

              {/* Withheld whenever the page is withholding real money: no
                  made-up arithmetic beside a figure we declined to show. */}
              {showFigure && (
                <Disclosure title={t(M.exampleTitle)} summary={t(M.exampleSummary, exampleVars)}>
                  <div className="flex items-start gap-3 rounded-lg border border-gray-200 bg-gray-50 p-4">
                    <Info className="mt-0.5 h-5 w-5 shrink-0 text-gray-500" aria-hidden="true" />
                    <p className="text-sm text-gray-600">{t(M.exampleNote)}</p>
                  </div>
                  <p className={PROSE}>{t(M.exampleP1, exampleVars)}</p>
                  <p className={PROSE}>{t(M.exampleP2, exampleVars)}</p>
                </Disclosure>
              )}

              <Link to="/zakat-education" className="link inline-flex items-center gap-1.5 pt-2">
                {t(M.zakatExplained)}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </section>

            <section aria-labelledby="zakat-faq">
              <h2 id="zakat-faq" className="section-title mb-6">{t(M.faqTitle)}</h2>
              <div className="card divide-y divide-gray-200 py-1 sm:py-1">
                {faqs.map((faq) => (
                  <Disclosure key={faq.question} variant="plain" title={faq.question}>
                    <p className={PROSE}>{faq.answer}</p>
                  </Disclosure>
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  )
}

export default ZakatCalculator
