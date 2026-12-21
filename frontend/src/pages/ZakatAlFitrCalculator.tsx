/**
 * /zakat-al-fitr-calculator: the per-person charity due before the Eid prayer,
 * plus the content that makes the page findable.
 *
 * Same pattern as /zakat-calculator (2026-12 redesign): steps on the left, the
 * result in a panel that stays in view on desktop. The arithmetic is unchanged:
 * household size, one sa' (taken at 2.75 kg) per head, and a staple food price
 * the visitor supplies. The result updates as they type.
 *
 * The price field starts empty. It used to default to $3/kg beside copy saying
 * "we do not supply one": a local price only the visitor knows is not ours to
 * guess. Until it is entered the panel shows the measure in kilograms and asks
 * for the price; the dollar value (and the Give link) appear once it is in.
 *
 * The worked example is gated on `hasUsableFigure` like every other worked
 * example on this site. The calculator's own figures are not gated: they are
 * arithmetic on a price the visitor typed, not a figure this site vouches for.
 */
import { useEffect, useState } from 'react'
import { Info, AlertCircle, ArrowRight, Clock } from 'lucide-react'
import { Link } from 'react-router-dom'
import { clsx } from 'clsx'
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
import { defineMessages, useFormat, useLocale, useT, LOCALES } from '../i18n'
import { C } from '../i18n/common'

const PROSE = 'text-gray-700 leading-relaxed'
const KG_PER_PERSON = 2.75 // The middle of the usual 2.5–3 kg conversion of one sa'.

const M = defineMessages({
  title: { en: 'Zakat al-fitr {year}: how much to pay, and when', ar: 'زكاة الفطر {year}: مقدارها ووقت إخراجها' },
  seoDescription: {
    en: 'Zakat al-fitr is one sa’ of staple food per person, due before the Eid prayer. Work out what your household owes, and see where scholars differ on paying its value in cash.',
    ar: 'زكاة الفطر صاع من القوت الغالب عن كل فرد، تُخرج قبل صلاة العيد. احسب ما يجب على أسرتك، وتعرّف على اختلاف العلماء في إخراج قيمتها نقدًا.',
  },
  lead: {
    en: 'A measure of staple food for every person in your household, given before the Eid prayer at the end of Ramadan.',
    ar: 'مقدار من القوت الغالب عن كل فرد من أفراد أسرتك، يُخرج قبل صلاة العيد في ختام رمضان.',
  },

  // Steps
  stepOf: { en: 'Step {n}', ar: 'الخطوة {n}' },
  step1Title: { en: 'Who you are paying for', ar: 'عمّن تُخرجها' },
  householdLabel: { en: 'Number of people in your household', ar: 'عدد أفراد أسرتك' },
  householdHelp: {
    en: 'Count yourself and everyone you support: spouse, children, elderly parents.',
    ar: 'احسب نفسك وجميع من تعولهم: الزوج أو الزوجة، والأولاد، والوالدين المسنّين.',
  },
  invalidHousehold: { en: 'Enter a whole number of 1 or more.', ar: 'أدخل عددًا صحيحًا يساوي 1 أو أكثر.' },
  step2Title: { en: 'How you will give it', ar: 'كيف ستُخرجها' },
  methodLegend: { en: 'Give it as', ar: 'أُخرجها' },
  methodMoney: { en: 'Money', ar: 'نقدًا' },
  methodMoneyHint: { en: 'The value of the food, in cash', ar: 'قيمة الطعام بالمال' },
  methodFood: { en: 'Food', ar: 'طعامًا' },
  methodFoodHint: { en: 'A staple such as wheat, rice or dates', ar: 'من القوت الغالب كالقمح أو الأرز أو التمر' },
  methodHelpTitle: { en: 'Can I give money instead of food?', ar: 'هل يجوز إخراج المال بدل الطعام؟' },
  methodHelp: {
    en: 'Scholars differ on whether the value may be given in place of the food. The choice is yours; either way the result shows both the measure and the value.',
    ar: 'اختلف العلماء في جواز إخراج القيمة بدلًا من الطعام. والاختيار لك، وتعرض النتيجة المقدار والقيمة معًا في الحالتين.',
  },
  priceLabel: { en: 'Price of 1 kg of your staple food (USD)', ar: 'سعر كيلوغرام واحد من القوت الغالب (بالدولار الأمريكي)' },
  priceHelp: {
    en: 'What you pay locally for wheat, rice, dates or whatever your staple is. We don’t suggest a price: it is local, and only you know it.',
    ar: 'ما تدفعه محليًا ثمنًا للقمح أو الأرز أو التمر أو أي قوت غالب عندك. ولا نقترح سعرًا، لأنه محلي لا يعرفه غيرك.',
  },
  pricePlaceholder: { en: 'e.g. 2.50', ar: 'مثلًا 2.50' },

  // Result panel
  step3Title: { en: 'What is due', ar: 'المقدار الواجب' },
  totalFood: { en: 'Staple food to give', ar: 'مقدار القوت الواجب' },
  totalMoney: { en: 'Total to give', ar: 'المبلغ الإجمالي' },
  kg: { en: '{kg} kg', ar: '{kg} كغ' },
  perPerson: { en: 'Per person', ar: 'عن كل فرد' },
  forHousehold: { en: 'For {household}', ar: 'عن {household}' },
  valueAtPrice: { en: 'Value at your price', ar: 'القيمة بحسب سعرك' },
  needPrice: {
    en: 'Enter the price of 1 kg of your staple food in step 2 to see the value in dollars.',
    ar: 'أدخل سعر كيلوغرام من القوت الغالب في الخطوة 2 لترى القيمة بالدولار.',
  },
  needHousehold: { en: 'Enter the number of people in step 1.', ar: 'أدخل عدد الأفراد في الخطوة 1.' },
  giveFitr: { en: 'Give zakat al-fitr', ar: 'أخرج زكاة الفطر' },
  formPrefilled: {
    en: 'The donation form opens with {amount} filled in.',
    ar: 'يُفتح نموذج التبرع وفيه مبلغ {amount}.',
  },
  saNote: {
    en: 'Based on a sa’ of 2.75 kg (the middle of the 2.5–3 kg range) and the food price you entered, not a price of ours.',
    ar: 'يعتمد هذا الحساب على صاع مقداره 2.75 كغ، وهو وسط المدى بين 2.5 و3 كغ، وعلى سعر القوت الذي أدخلته أنت، لا على سعر من عندنا.',
  },
  guidance: {
    en: 'This is guidance, not a religious ruling. For your own situation, ask a qualified scholar.',
    ar: 'هذا إرشاد عام وليس فتوى شرعية. وفي ما يخصّ حالتك، يُرجى سؤال عالم مؤهَّل.',
  },

  // Timing
  deadlineTitle: { en: 'Give it before the Eid prayer', ar: 'أخرجها قبل صلاة العيد' },
  deadlineBefore: { en: 'It must reach the people it is for ', ar: 'يجب أن تصل إلى مستحقيها ' },
  deadlineStrong: { en: 'before the Eid prayer', ar: 'قبل صلاة العيد' },
  deadlineAfter: {
    en: '; given after the prayer, it counts as ordinary charity. Give it two or three days before Eid: most charities stop collecting a day or so early.',
    ar: '، فإن أُخرجت بعد الصلاة عُدّت صدقة عادية. أخرجها قبل العيد بيومين أو ثلاثة، فأكثر الجمعيات الخيرية تُغلق باب الاستلام قبل العيد بيوم أو نحوه.',
  },

  // Explanations
  learnTitle: { en: 'How zakat al-fitr works', ar: 'زكاة الفطر: ما ينبغي أن تعرفه' },
  learnLead: {
    en: 'What it is, how much, and where scholars differ.',
    ar: 'ما هي، وما مقدارها، ومواضع اختلاف العلماء فيها.',
  },
  whatTitle: { en: 'What zakat al-fitr is', ar: 'ما زكاة الفطر' },
  whatSummary: { en: 'A food measure per person, due before Eid', ar: 'مقدار من الطعام عن كل فرد، يُخرج قبل العيد' },
  whatP1: {
    en: 'Zakat al-fitr, often called fitrana or sadaqat al-fitr, is a small payment due at the end of Ramadan, and it works quite differently from the yearly zakat on wealth. It is not a percentage of what you own, it does not depend on holding wealth for a lunar year, and it is not measured against the nisab. It is a fixed measure of staple food, given once, for every person in the household.',
    ar: 'زكاة الفطر، وتُسمّى أيضًا صدقة الفطر أو «الفطرة»، صدقة يسيرة تجب في ختام رمضان، وتختلف كثيرًا عن زكاة المال السنوية. فهي ليست نسبة مما تملك، ولا يُشترط لها حولان الحول، ولا تُقاس على النصاب. بل هي مقدار ثابت من القوت الغالب، يُخرج مرة واحدة عن كل فرد من أفراد الأسرة.',
  },
  whatP2: {
    en: 'Because it is due for each person, the size of your family decides the amount far more than the size of your savings. It is due from anyone who has food beyond what their household needs for the day of Eid and the night before, which includes many people who owe no zakat on wealth at all. Its purpose is simple: to reach a poor family in time for them to eat well on the morning of Eid, not some time afterwards.',
    ar: 'ولأنها واجبة عن كل فرد، فإن عدد أفراد أسرتك هو الذي يحدد مقدارها أكثر بكثير مما تحدده مدخراتك. وتجب على كل من كان عنده طعام زائد عن حاجة أهل بيته يوم العيد وليلته، وبذلك تشمل كثيرًا من الناس الذين لا تجب عليهم زكاة المال أصلًا. والغاية منها واضحة: أن تصل إلى الأسرة الفقيرة في الوقت المناسب لتطعم طعامًا طيبًا صباح العيد، لا في وقت لاحق.',
  },
  howMuchTitle: { en: 'How much is due', ar: 'مقدارها' },
  howMuchSummary: { en: 'One sa’, about 2.5–3 kg of staple food', ar: 'صاع واحد، أي نحو 2.5 إلى 3 كغ من القوت الغالب' },
  howMuchP1: {
    en: 'The measure is one sa’ per person. A sa’ is a measure of volume from the time of the Prophet ﷺ, equal to four mudd (a mudd is roughly two cupped handfuls). Its modern weight depends on what is being measured, since a sa’ of dates and a sa’ of wheat do not weigh the same. That is why it is given as a range rather than a single number: about 2.5 to 3 kilograms of staple food is the usual conversion, and this calculator uses the middle of that range.',
    ar: 'المقدار صاع واحد عن كل فرد. والصاع مكيال من عهد النبي ﷺ، يساوي أربعة أمداد، والمُدّ ملء الكفّين المجموعتين تقريبًا. وتحويله إلى وزن حديث يختلف باختلاف ما يُكال، إذ لا يتساوى وزن صاع من التمر وصاع من القمح. ولهذا تجده مذكورًا بمدى لا برقم واحد: فالتحويل المعتاد ما بين 2.5 و3 كيلوغرامات تقريبًا من القوت الغالب، والحاسبة تعتمد وسط هذا المدى.',
  },
  howMuchP2: {
    en: 'The staple is whatever people actually eat where you live: wheat, rice, barley, dates, raisins, corn. There is no need to send a particular grain across the world, and nothing is gained by giving a food nobody in the area cooks with.',
    ar: 'والقوت الغالب هو ما يأكله الناس فعلًا في بلدك: القمح، أو الأرز، أو الشعير، أو التمر، أو الزبيب، أو الذرة. ولا يُشترط إرسال حبوب بعينها إلى الطرف الآخر من العالم، ولا فائدة في إعطاء طعام لا يطبخه أحد في تلك المنطقة.',
  },
  foodOrMoneyTitle: { en: 'Food, or money instead?', ar: 'طعامًا أم نقدًا؟' },
  foodOrMoneySummary: { en: 'Scholars differ; we collect it in cash', ar: 'اختلف العلماء؛ ونحن نجمعها نقدًا' },
  foodOrMoneyStrong: {
    en: 'This is the point on which scholars genuinely differ.',
    ar: 'هذه هي المسألة التي اختلف فيها العلماء اختلافًا حقيقيًا.',
  },
  foodOrMoneyP1: {
    en: ' Many hold that the value may be paid in cash rather than in grain: the purpose is to meet a need on the day of Eid, money meets that need more flexibly than a sack of rice, and a family that already has rice may need something else entirely. This position is most often associated with the Hanafi school, and it is how most charities, including this one, collect it.',
    ar: ' فكثير منهم يرون جواز إخراج القيمة نقدًا بدلًا من الحبوب: لأن المقصود سدّ الحاجة يوم العيد، والمال يسدّها بمرونة أكبر من كيس أرز، وقد تحتاج أسرة عندها أرز إلى شيء آخر تمامًا. وهذا القول هو الأشهر نسبةً إلى المذهب الحنفي، وعليه تقوم أكثر الجمعيات الخيرية، ومنها جمعيتنا، في جمع زكاة الفطر.',
  },
  foodOrMoneyP2: {
    en: 'Other scholars hold that the obligation was specified as food and should be given as food. On this view the food is part of the ruling, not a detail of it, and paying the value replaces what was actually prescribed. Both positions have strong support, and this page does not choose between them. The calculator shows the measure in kilograms and the value in dollars side by side, so you can act on the position you follow.',
    ar: 'ويرى علماء آخرون أن الواجب نُصّ عليه طعامًا فيُخرج طعامًا. فالمقدار على هذا القول ليس أمرًا عارضًا في الحكم بل جزء منه، وإخراج القيمة استبدال لشيء بغير ما شُرع. ولكلا القولين أدلة وقائلون معتبرون، ولا تختار هذه الصفحة بينهما. وتعرض الحاسبة المقدار بالكيلوغرام والقيمة بالدولار جنبًا إلى جنب، لتعمل بالقول الذي تتبعه.',
  },
  exampleTitle: { en: 'A worked example', ar: 'مثال تطبيقي' },
  exampleSummary: { en: 'A family of five', ar: 'أسرة من خمسة أفراد' },
  exampleNote: {
    en: 'Illustrative only. The food price below is a round, made-up number to show the arithmetic; it is not a price we are quoting. Use your own local price in the calculator.',
    ar: 'للتوضيح فقط. سعر الطعام أدناه رقم مفترض اختير لبيان طريقة الحساب، وليس سعرًا نقترحه. استخدم سعرك المحلي في الحاسبة.',
  },
  exampleIntro: {
    en: 'Two parents and three children make five people, so five shares are due. Suppose the staple where you live is rice, and that it costs $4 a kilogram.',
    ar: 'الوالدان والأولاد الثلاثة خمسة أفراد، فيجب عنهم خمسة آصع. لنفترض أن القوت الغالب في بلدك الأرز، وأن سعره {price} للكيلوغرام على سبيل المثال.',
  },
  examplePerPersonLabel: { en: 'Per person:', ar: 'عن كل فرد:' },
  examplePerPerson: {
    en: 'one sa’, taken as 2.75 kg, so 2.75 kg × $4 = $11.',
    ar: 'صاع واحد، مقدَّر بـ2.75 كغ، أي 2.75 كغ × {price} = {perPerson}.',
  },
  exampleHouseholdLabel: { en: 'For the household:', ar: 'عن الأسرة:' },
  exampleHousehold: {
    en: '5 × 2.75 kg = 13.75 kg of rice, or 5 × $11 = $55 if you are giving the value.',
    ar: '5 × 2.75 كغ = 13.75 كغ من الأرز، أو 5 × {perPerson} = {total} إن كنت تُخرج القيمة.',
  },
  exampleOutro: {
    en: 'Both figures describe the same obligation: 13.75 kg of rice delivered, or $55 given so that someone can buy it. Which of the two fulfills it is the question scholars differ on, set out above. Either way, it needs to reach the people it is for before the Eid prayer.',
    ar: 'كلا الرقمين يعبّر عن الواجب نفسه: 13.75 كغ من الأرز تُسلَّم، أو {total} تُعطى ليُشترى بها. وأيّهما تبرأ به الذمة هي المسألة التي اختلف فيها العلماء كما سبق. وفي الحالتين يجب أن تصل إلى أيدي المستحقين قبل صلاة العيد.',
  },
  whoTitle: { en: 'Who receives it', ar: 'مستحقوها' },
  whoSummary: { en: 'The poor and needy, not your own dependents', ar: 'الفقراء والمساكين، لا من تعولهم' },
  whoBody: {
    en: 'Zakat al-fitr goes to the poor and needy, the first two of the groups entitled to zakat. It is not given to your own parents, children or spouse, since supporting them is already your responsibility, and it is not used for mosque running costs or general good causes. Giving it locally, so that it reaches a family in your own community in time for Eid morning, is commonly encouraged, though sending it where the need is greater is also widely accepted.',
    ar: 'تُدفع زكاة الفطر إلى الفقراء والمساكين، وهما أول صنفين من الأصناف المستحقة للزكاة. ولا تُعطى لوالديك ولا لأولادك ولا لزوجك، لأن نفقتهم واجبة عليك أصلًا، ولا تُصرف في نفقات تشغيل المساجد أو أعمال الخير العامة. والمستحب عادةً إخراجها محليًا لتصل إلى أسرة في مجتمعك تطعم منها صباح العيد، وإن كان إرسالها إلى حيث الحاجة أشدّ مقبولًا أيضًا على نطاق واسع.',
  },
  nisabLink: {
    en: 'How the nisab works for zakat on wealth, a different obligation',
    ar: 'كيف يُحسب النصاب في زكاة المال، وهي فريضة مختلفة',
  },
  faqTitle: { en: 'Common questions', ar: 'أسئلة شائعة' },

  // FAQ
  faq1Q: { en: 'How much is zakat al-fitr this year?', ar: 'كم تبلغ زكاة الفطر هذا العام؟' },
  faq1A: {
    en: 'It is defined as a measure of staple food, not a sum of money: one sa’ per person, usually put at between 2.5 and 3 kilograms of wheat, rice, barley, dates or whatever the staple is where you live. So there is no single dollar figure for the year, and any site that quotes one is quoting a local food price, not the rule itself. Work out what one sa’ of your local staple costs, or ask your mosque, which will usually announce a figure for the area shortly before Eid.',
    ar: 'الواجب مقدَّر بكيل من القوت الغالب لا بمبلغ من المال: صاع واحد عن كل فرد، ويُقدَّر عادةً بما بين 2.5 و3 كيلوغرامات من القمح أو الأرز أو الشعير أو التمر أو أيّ قوت غالب في بلدك. فليس للعام رقم واحد بالدولار، وأي موقع يذكر رقمًا فإنما يذكر سعرًا محليًا للطعام لا الحكم نفسه. احسب ثمن صاع من القوت الغالب في بلدك، أو اسأل مسجدك، فعادةً ما يعلن رقمًا للمنطقة قُبيل العيد.',
  },
  faq2Q: { en: 'Who has to pay zakat al-fitr?', ar: 'على من تجب زكاة الفطر؟' },
  faq2A: {
    en: 'It is due from every Muslim who has food beyond what they and their dependents need for the day of Eid and the night before, a much lower bar than the nisab that applies to zakat on wealth. It is due for each person, not each household, so the amount grows with the number of people, not with how much anyone owns. In practice the head of the household usually pays for the whole family at once.',
    ar: 'تجب على كل مسلم عنده طعام زائد عن حاجته وحاجة من يعول يوم العيد وليلته، وهو حدّ أدنى بكثير من النصاب الذي تُناط به زكاة المال. وهي واجبة عن كل فرد لا عن كل أسرة، فيزيد مقدارها بزيادة عدد الأفراد لا بمقدار ما يملكون. وفي الواقع يُخرج ربّ الأسرة عادةً نصيب الأسرة كلها دفعة واحدة.',
  },
  faq3Q: { en: 'Do I pay it for my children?', ar: 'هل أُخرجها عن أولادي؟' },
  faq3A: {
    en: 'Yes. It covers every member of the household, children included, and is normally paid for them by whoever supports them. A baby born before the end of Ramadan is generally included; scholars differ over a child born during the night before Eid, and over an unborn child, with most holding that it is not owed for one. Adult dependents you support, such as an elderly parent living with you, are usually counted the same way.',
    ar: 'نعم، فالوجوب يشمل كل فرد من أفراد الأسرة، ومنهم الأولاد، ويُخرجها عنهم في العادة من يعولهم. والمولود قبل نهاية رمضان يدخل فيها عمومًا؛ واختلف العلماء في المولود ليلة العيد، وفي وجوبها عن الجنين، وأكثرهم على أنها لا تجب عنه. ومن تعولهم من البالغين، كوالد مسنّ يسكن معك، يُحسبون عادةً بالطريقة نفسها.',
  },
  faq4Q: { en: 'When is the deadline?', ar: 'ما آخر موعد لإخراجها؟' },
  faq4A: {
    en: 'It must reach the people it is for before the Eid prayer. This is what people most often get wrong, because charity given later in the day feels as if it should still count. Scholars differ on how early it may be paid, some allowing it in the last days of Ramadan and others from the start of the month, but nobody disputes the end of the window. Paying two or three days ahead is the safe course, and it gives time for the money to become food.',
    ar: 'يجب أن تصل إلى مستحقيها قبل صلاة العيد، وهذا أكثر ما يخطئ فيه الناس، إذ يُظنّ أن الصدقة المعطاة في وقت لاحق من يوم العيد تُجزئ أيضًا. واختلف العلماء في أول وقت يجوز فيه إخراجها، فبعضهم يجيزه في الأيام الأخيرة من رمضان، وبعضهم من أول الشهر، لكن لا خلاف في نهاية الوقت. وإخراجها قبل العيد بيومين أو ثلاثة هو الأحوط، وبه يتسنّى تحويل المال إلى طعام في الوقت المناسب.',
  },
  faq5Q: { en: 'Can I pay money instead of food?', ar: 'هل يجوز إخراج المال بدلًا من الطعام؟' },
  faq5A: {
    en: 'Scholars differ on this, and the difference is real, not a technicality. Many hold that the value may be paid in cash, because the aim is to meet a need on the day of Eid and money meets it more flexibly than a sack of grain; this position is most often associated with the Hanafi school, and most charities follow it. Others hold that it was specified as food and should be given as food, and that paying the value changes what was prescribed. We don’t rule between them; ask a scholar you trust, or follow the practice of your school.',
    ar: 'اختلف العلماء في ذلك، وهو خلاف حقيقي لا مسألة شكلية. فكثير منهم يرون جواز دفع القيمة نقدًا، لأن المقصود سدّ الحاجة يوم العيد، والمال يسدّها بمرونة أكبر من كيس حبوب؛ وهذا القول هو الأشهر نسبةً إلى المذهب الحنفي، وعليه تعمل أكثر الجمعيات الخيرية. ويرى آخرون أن الواجب نُصّ عليه طعامًا فيُخرج طعامًا، وأن استبدال القيمة به تغيير لما شُرع. ونحن لا نرجّح بين القولين؛ فاسأل عالمًا تثق به، أو اتبع ما عليه مذهبك.',
  },
  faq6Q: { en: 'What happens if I miss it?', ar: 'ماذا لو فاتني إخراجها؟' },
  faq6A: {
    en: 'The widely taught position is that paying after the Eid prayer no longer counts as zakat al-fitr but as ordinary charity, so the obligation is still outstanding. Most scholars hold that you should still pay it as soon as you realize, since a debt is not cancelled by being late, and many add that repentance is due where the delay was avoidable. If you have missed several years, the amount is worked out per person, per year, and it is worth asking someone qualified how to settle it.',
    ar: 'القول الذي يُدرَّس على نطاق واسع أن إخراجها بعد صلاة العيد لا يُعدّ زكاة فطر، بل يُحسب صدقة عادية، فيبقى الواجب في الذمة. ويرى أكثر العلماء أن عليك إخراجها متى تنبّهت، لأن الدين لا يسقط بالتأخير، ويضيف كثير منهم أن التوبة مطلوبة إن كان التأخير بغير عذر. وإن فاتتك سنوات عدة، فالواجب يُحسب عن كل فرد عن كل سنة، ويحسن أن تسأل أهل العلم عن كيفية قضائها.',
  },

  // Structured data
  webAppDescription: {
    en: 'A free zakat al-fitr calculator: enter your household size and the price of a staple food, and see the measure and the value due before the Eid prayer.',
    ar: 'حاسبة مجانية لزكاة الفطر: أدخل عدد أفراد أسرتك وسعر القوت الغالب، لتعرف المقدار والقيمة الواجبين قبل صلاة العيد.',
  },
  howToName: { en: 'How to work out your zakat al-fitr', ar: 'كيف تحسب زكاة الفطر' },
  howToDescription: {
    en: 'Four steps from the size of your household to the amount due before the Eid prayer.',
    ar: 'أربع خطوات من عدد أفراد أسرتك إلى المقدار الواجب قبل صلاة العيد.',
  },
  step1Name: { en: 'Count everyone in the household', ar: 'عُدّ أفراد الأسرة جميعًا' },
  step1Text: {
    en: 'Yourself, your spouse, your children and anyone else you support: it is due for each person.',
    ar: 'نفسك، وزوجك، وأولادك، ومن تعولهم، فهي واجبة عن كل فرد.',
  },
  step2Name: { en: 'Take one sa’ per person', ar: 'صاع واحد عن كل فرد' },
  step2Text: {
    en: 'One sa’ is a measure of staple food, usually put at between 2.5 and 3 kilograms of wheat, rice, barley or dates.',
    ar: 'الصاع مكيال للقوت الغالب، يُقدَّر عادةً بما بين 2.5 و3 كيلوغرامات من القمح أو الأرز أو الشعير أو التمر.',
  },
  step3Name: { en: 'Give it as food, or as its value', ar: 'أخرجها طعامًا أو قيمته' },
  step3Text: {
    en: 'Whether the value may be given in place of the food is a point on which scholars differ; follow the position of your school or teacher.',
    ar: 'جواز إخراج القيمة النقدية بدلًا من الطعام مسألة اختلف فيها العلماء؛ فاتبع قول مذهبك أو شيخك.',
  },
  step4Name: { en: 'Give it before the Eid prayer', ar: 'أخرجها قبل صلاة العيد' },
  step4Text: {
    en: 'It must reach the people it is for before the prayer. Given afterwards, it is widely held to count as ordinary charity rather than zakat al-fitr.',
    ar: 'يجب أن تصل إلى مستحقيها قبل الصلاة. فإن أُخرجت بعدها، فالقول المشهور أنها تُعدّ صدقة عادية لا زكاة فطر.',
  },
})

const StepHeading = ({ n, label, id, title }: { n: string; label: string; id: string; title: string }) => (
  <div className="flex items-start gap-3">
    <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-900 text-sm font-semibold text-white">
      {n}
    </span>
    <div>
      <p className="text-xs font-medium text-gray-500">{label}</p>
      <h2 id={id} className="text-2xl font-semibold text-primary-950">{title}</h2>
    </div>
  </div>
)

const ZakatAlFitrCalculator = () => {
  const t = useT()
  const locale = useLocale()
  const fmt = useFormat()
  const [householdInput, setHouseholdInput] = useState('1')
  const [priceInput, setPriceInput] = useState('')
  const [calculationMethod, setCalculationMethod] = useState<'food' | 'monetary'>('monetary')

  const [nisab, setNisab] = useState<NisabData | null>(null)
  const [nisabLoaded, setNisabLoaded] = useState(false)

  useEffect(() => {
    let active = true
    void fetchNisab().then((data) => {
      if (!active) return
      setNisab(data)
      setNisabLoaded(true)
    })
    return () => {
      active = false
    }
  }, [])

  // The single gate on printing made-up money (the worked example) on this page.
  const showFigure = nisabLoaded && hasUsableFigure(nisab)
  const year = currentYear()

  const householdNumber = Number(householdInput)
  const householdValid = householdInput.trim() !== '' && Number.isInteger(householdNumber) && householdNumber >= 1
  const householdSize = householdValid ? householdNumber : 0
  const price = Number(priceInput)
  const hasPrice = priceInput.trim() !== '' && Number.isFinite(price) && price > 0

  const totalKg = householdSize * KG_PER_PERSON
  const totalAmount = hasPrice ? totalKg * price : null
  const perPersonAmount = hasPrice ? KG_PER_PERSON * price : null

  const dollars = (n: number) => fmt.money(Math.round(n * 100), { decimals: true })
  const kg = (n: number) => t(M.kg, { kg: fmt.number(n) })
  const household = (n: number) =>
    locale === 'en'
      ? `${n} ${n === 1 ? 'person' : 'people'}`
      : fmt.plural(n, { one: 'فرد واحد', two: 'فردين', few: '{count} أفراد', many: '{count} فردًا', other: '{count} فرد' })
  const step = (n: number) => fmt.number(n)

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
      { name: t(C.zakatAlFitrCalculator), path: `${prefix}/zakat-al-fitr-calculator` },
    ]),
    getFaqJsonLd(faqs),
    getWebApplicationJsonLd({
      name: t(C.zakatAlFitrCalculator),
      description: t(M.webAppDescription),
      path: `${prefix}/zakat-al-fitr-calculator`,
    }),
    getHowToJsonLd({
      name: t(M.howToName),
      description: t(M.howToDescription),
      steps: [
        { name: t(M.step1Name), text: t(M.step1Text) },
        { name: t(M.step2Name), text: t(M.step2Text) },
        { name: t(M.step3Name), text: t(M.step3Text) },
        { name: t(M.step4Name), text: t(M.step4Text) },
      ],
    }),
  ]

  const title = t(M.title, { year })

  // The made-up round numbers of the worked example (used by the Arabic text;
  // the English text carries them as written).
  const exampleVars = { price: fmt.money(400), perPerson: fmt.money(1100), total: fmt.money(5500) }

  const methods = [
    { value: 'monetary' as const, label: M.methodMoney, hint: M.methodMoneyHint },
    { value: 'food' as const, label: M.methodFood, hint: M.methodFoodHint },
  ]

  const headlineIsMoney = calculationMethod === 'monetary'

  return (
    <div className="bg-white">
      <SEOHead title={title} description={t(M.seoDescription)} canonicalPath="/zakat-al-fitr-calculator" jsonLd={jsonLd} />

      <PageHeader
        title={title}
        crumbs={[{ to: '/zakat-education', label: t(C.zakat) }]}
        crumbLabel={t(C.zakatAlFitrCalculator)}
        description={t(M.lead)}
      />

      <div className="section-container py-10 sm:py-14">
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_24rem] xl:gap-12">
          <form className="space-y-6" onSubmit={(e) => e.preventDefault()}>
            <section className="card sm:p-8" aria-labelledby="fitr-step-1">
              <StepHeading n={step(1)} label={t(M.stepOf, { n: step(1) })} id="fitr-step-1" title={t(M.step1Title)} />
              <div className="mt-6 max-w-xs">
                <label htmlFor="fitr-household" className="label">{t(M.householdLabel)}</label>
                <input
                  id="fitr-household"
                  type="number"
                  min="1"
                  step="1"
                  inputMode="numeric"
                  value={householdInput}
                  onChange={(e) => setHouseholdInput(e.target.value)}
                  aria-invalid={!householdValid}
                  aria-describedby="fitr-household-help"
                  className="input-field"
                />
              </div>
              {!householdValid && householdInput.trim() !== '' ? (
                <p id="fitr-household-help" className="field-error" role="alert">
                  <AlertCircle className="h-4 w-4" aria-hidden="true" />
                  {t(M.invalidHousehold)}
                </p>
              ) : (
                <p id="fitr-household-help" className="help-text">{t(M.householdHelp)}</p>
              )}
            </section>

            <section className="card sm:p-8" aria-labelledby="fitr-step-2">
              <StepHeading n={step(2)} label={t(M.stepOf, { n: step(2) })} id="fitr-step-2" title={t(M.step2Title)} />

              <fieldset className="mt-6">
                <legend className="label">{t(M.methodLegend)}</legend>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {methods.map((m) => (
                    <label
                      key={m.value}
                      className={clsx(
                        'flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors',
                        calculationMethod === m.value
                          ? 'border-primary-600 bg-primary-50/60 ring-1 ring-primary-600'
                          : 'border-gray-300 hover:border-primary-300',
                      )}
                    >
                      <input
                        type="radio"
                        name="method"
                        value={m.value}
                        checked={calculationMethod === m.value}
                        onChange={() => setCalculationMethod(m.value)}
                        className="mt-1 h-4 w-4 accent-primary-700"
                      />
                      <span>
                        <span className="block font-semibold text-gray-900">{t(m.label)}</span>
                        <span className="block text-sm text-gray-600">{t(m.hint)}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <Disclosure className="mt-3" variant="plain" title={<span className="text-sm font-medium text-primary-800">{t(M.methodHelpTitle)}</span>}>
                <p className="text-sm text-gray-700">{t(M.methodHelp)}</p>
              </Disclosure>

              <div className="mt-4 max-w-xs">
                <label htmlFor="fitr-price" className="label">{t(M.priceLabel)}</label>
                <div className="relative">
                  <span className="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3.5 text-sm text-gray-500">$</span>
                  <input
                    id="fitr-price"
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={priceInput}
                    onChange={(e) => setPriceInput(e.target.value)}
                    placeholder={t(M.pricePlaceholder)}
                    aria-describedby="fitr-price-help"
                    className="input-field ps-8"
                  />
                </div>
              </div>
              <p id="fitr-price-help" className="help-text">{t(M.priceHelp)}</p>
            </section>
          </form>

          <aside className="space-y-4 lg:sticky lg:top-24">
            <section
              aria-labelledby="fitr-result"
              className="overflow-hidden rounded-2xl border border-gray-200/80 bg-white shadow-[0_12px_32px_-16px_rgba(14,18,50,0.25)]"
            >
              <div className="flex items-center gap-3 border-b border-gray-100 px-6 py-4">
                <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-900 text-sm font-semibold text-white">
                  {step(3)}
                </span>
                <h2 id="fitr-result" className="text-xl font-semibold text-primary-950">{t(M.step3Title)}</h2>
              </div>

              <div className="space-y-4 px-6 py-5" aria-live="polite">
                {!householdValid ? (
                  <p className="text-sm text-gray-600">{t(M.needHousehold)}</p>
                ) : (
                  <>
                    <div className="rounded-xl bg-sand-50 px-4 py-4 ring-1 ring-sand-200">
                      <p className="text-sm font-medium text-gray-600">
                        {headlineIsMoney && totalAmount !== null ? t(M.totalMoney) : t(M.totalFood)}
                      </p>
                      <p className="mt-1 font-heading text-4xl font-semibold text-primary-950 tabular-nums">
                        {headlineIsMoney && totalAmount !== null ? dollars(totalAmount) : kg(totalKg)}
                      </p>
                      <p className="mt-1 text-sm text-gray-600">{t(M.forHousehold, { household: household(householdSize) })}</p>
                    </div>

                    <dl className="divide-y divide-gray-100 text-sm">
                      <div className="flex items-baseline justify-between gap-4 py-2">
                        <dt className="text-gray-600">{t(M.perPerson)}</dt>
                        <dd className="font-semibold text-gray-900 tabular-nums">
                          {kg(KG_PER_PERSON)}
                          {perPersonAmount !== null && <span className="font-normal text-gray-500"> · {dollars(perPersonAmount)}</span>}
                        </dd>
                      </div>
                      {headlineIsMoney && totalAmount !== null ? (
                        <div className="flex items-baseline justify-between gap-4 py-2">
                          <dt className="text-gray-600">{t(M.totalFood)}</dt>
                          <dd className="font-semibold text-gray-900 tabular-nums">{kg(totalKg)}</dd>
                        </div>
                      ) : totalAmount !== null ? (
                        <div className="flex items-baseline justify-between gap-4 py-2">
                          <dt className="text-gray-600">{t(M.valueAtPrice)}</dt>
                          <dd className="font-semibold text-gray-900 tabular-nums">{dollars(totalAmount)}</dd>
                        </div>
                      ) : null}
                    </dl>

                    {totalAmount === null && (
                      <p className="alert-info">
                        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{t(M.needPrice)}</span>
                      </p>
                    )}

                    {totalAmount !== null && totalAmount > 0 && (
                      <>
                        <Link
                          to={`/donate?purpose=${encodeURIComponent('Zakat al-Fitr')}&amount=${totalAmount.toFixed(2)}`}
                          className="btn-primary btn-lg w-full gap-2"
                        >
                          {t(M.giveFitr)}
                          <ArrowRight className="h-5 w-5" aria-hidden="true" />
                        </Link>
                        <p className="text-center text-xs text-gray-500">{t(M.formPrefilled, { amount: dollars(totalAmount) })}</p>
                      </>
                    )}

                    {hasPrice && <p className="text-xs text-gray-500">{t(M.saNote)}</p>}
                  </>
                )}
              </div>
            </section>

            {/* Timing: the part people most often get wrong, so it stays open. */}
            <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5" aria-labelledby="fitr-deadline">
              <h2 id="fitr-deadline" className="flex items-center gap-2 font-heading text-lg font-semibold text-amber-900">
                <Clock className="h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
                {t(M.deadlineTitle)}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-amber-900">
                {t(M.deadlineBefore)}
                <strong>{t(M.deadlineStrong)}</strong>
                {t(M.deadlineAfter)}
              </p>
            </section>

            <p className="flex items-start gap-2 px-1 text-xs text-gray-600">
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {t(M.guidance)}
            </p>
          </aside>
        </div>
      </div>

      {/* The explanations, folded. The text stays in the DOM (and the FAQ in the schema). */}
      <div className="section-alt">
        <div className="section-container">
          <div className="max-w-3xl space-y-14">
            <section aria-labelledby="fitr-learn" className="space-y-3">
              <h2 id="fitr-learn" className="section-title">{t(M.learnTitle)}</h2>
              <p className="section-lead !mt-1 pb-3">{t(M.learnLead)}</p>

              <Disclosure title={t(M.whatTitle)} summary={t(M.whatSummary)}>
                <p className={PROSE}>{t(M.whatP1)}</p>
                <p className={PROSE}>{t(M.whatP2)}</p>
              </Disclosure>

              <Disclosure title={t(M.howMuchTitle)} summary={t(M.howMuchSummary)}>
                <p className={PROSE}>{t(M.howMuchP1)}</p>
                <p className={PROSE}>{t(M.howMuchP2)}</p>
              </Disclosure>

              <Disclosure title={t(M.foodOrMoneyTitle)} summary={t(M.foodOrMoneySummary)}>
                <p className={PROSE}>
                  <strong>{t(M.foodOrMoneyStrong)}</strong>
                  {t(M.foodOrMoneyP1)}
                </p>
                <p className={PROSE}>{t(M.foodOrMoneyP2)}</p>
              </Disclosure>

              {/* Withheld whenever the page is withholding dollar figures, on
                  the same rule as /nisab and /zakat-calculator. */}
              {showFigure && (
                <Disclosure title={t(M.exampleTitle)} summary={t(M.exampleSummary)}>
                  <div className="flex items-start gap-3 rounded-lg border border-gray-200 bg-gray-50 p-4">
                    <Info className="mt-0.5 h-5 w-5 shrink-0 text-gray-500" aria-hidden="true" />
                    <p className="text-sm text-gray-600">{t(M.exampleNote)}</p>
                  </div>
                  <p className={PROSE}>{t(M.exampleIntro, exampleVars)}</p>
                  <ul className="space-y-2 text-gray-700">
                    <li>
                      <strong>{t(M.examplePerPersonLabel)}</strong> {t(M.examplePerPerson, exampleVars)}
                    </li>
                    <li>
                      <strong>{t(M.exampleHouseholdLabel)}</strong> {t(M.exampleHousehold, exampleVars)}
                    </li>
                  </ul>
                  <p className={PROSE}>{t(M.exampleOutro, exampleVars)}</p>
                </Disclosure>
              )}

              <Disclosure title={t(M.whoTitle)} summary={t(M.whoSummary)}>
                <p className={PROSE}>{t(M.whoBody)}</p>
                <Link to="/nisab" className="link inline-flex items-center gap-1.5">
                  {t(M.nisabLink)}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Disclosure>
            </section>

            <section aria-labelledby="fitr-faq">
              <h2 id="fitr-faq" className="section-title mb-6">{t(M.faqTitle)}</h2>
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

export default ZakatAlFitrCalculator
