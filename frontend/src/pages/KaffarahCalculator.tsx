/**
 * /kaffarah-calculator: expiation for a deliberately broken fast or oath,
 * plus the content that makes the page findable.
 *
 * Same pattern as /zakat-calculator (2026-12 redesign): steps on the left, the
 * result in a panel that stays in view on desktop, updating as you type. The
 * arithmetic is unchanged: sixty people fed per day broken, at a cost per
 * person the visitor supplies. The cost field starts empty (it used to default
 * to $10 beside copy saying "we do not supply a figure").
 *
 * The single most important thing this page has to do is tell people who do
 * NOT owe kaffarah that they do not owe it: a fast missed through illness or
 * travel is made up, not expiated. That notice stays open, above the tool.
 *
 * The worked example is gated on `hasUsableFigure`, like every worked example
 * on this site.
 */
import { useEffect, useState } from 'react'
import { Info, AlertCircle, ArrowRight } from 'lucide-react'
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
const PEOPLE_PER_DAY = 60

const M = defineMessages({
  title: {
    en: 'Kaffarah calculator {year}: expiation for a broken fast or oath',
    ar: 'حاسبة الكفارة {year}: كفارة الصيام واليمين',
  },
  seoDescription: {
    en: 'Kaffarah is the expiation for a deliberately broken fast or oath. See the graded options, how the schools differ, and when a missed fast is simply made up instead.',
    ar: 'الكفارة هي ما يجب على من أفطر في رمضان عمدًا أو حنث في يمينه. تعرّف على خياراتها المرتّبة، واختلاف المذاهب فيها، ومتى يكفي قضاء الصوم الفائت دون كفارة.',
  },
  lead: {
    en: 'Kaffarah is owed when an obligation is broken deliberately. A fast missed through illness or travel is made up, not expiated.',
    ar: 'تجب الكفارة عند الإخلال بالواجب عمدًا. أما الصوم الذي فات بسبب المرض أو السفر فيُقضى، ولا كفارة فيه.',
  },
  invalidDays: { en: 'Enter a whole number of 1 or more.', ar: 'أدخل عددًا صحيحًا يساوي 1 أو أكثر.' },

  // What it is not
  notTitle: { en: 'What kaffarah is not', ar: 'ما ليس من الكفارة' },
  notBefore: {
    en: 'A fast missed through illness, travel, pregnancy, nursing, menstruation or genuine forgetfulness is ',
    ar: 'الصوم الذي فات بسبب المرض أو السفر أو الحمل أو الرضاع أو الحيض أو النسيان الحقيقي ',
  },
  notStrong: { en: 'made up day for day', ar: 'يُقضى يومًا بيوم' },
  notAfter: {
    en: ', and no kaffarah is owed. If you cannot fast at all because of a chronic illness, fidya applies instead: one person fed for each day missed.',
    ar: '، ولا كفارة فيه. وإن كنت لا تستطيع الصيام أصلًا بسبب مرض مزمن، فالواجب الفدية بدلًا منه: إطعام مسكين واحد عن كل يوم فات.',
  },

  // Form
  stepOf: { en: 'Step {n}', ar: 'الخطوة {n}' },
  step1Title: { en: 'Days broken deliberately', ar: 'الأيام التي أُفطرت عمدًا' },
  step2Title: { en: 'Cost of the feeding option', ar: 'تكلفة خيار الإطعام' },
  step3Title: { en: 'What it comes to', ar: 'مقدار الكفارة' },
  formIntro: {
    en: 'This works out the feeding option only: sixty people for each day broken deliberately. Whether feeding is the option that applies to you depends on the order of the options, which is a question for a scholar, not a calculator.',
    ar: 'تحسب هذه الأداة تكلفة خيار الإطعام وحده، بواقع ستين شخصًا عن كل يوم أُفطر عمدًا. أما هل الإطعام هو الخيار الذي ينطبق عليك، فيتوقف على ترتيب الخيارات، وهي مسألة يُسأل عنها أهل العلم لا الحاسبة.',
  },
  daysLabel: { en: 'Number of Ramadan days broken deliberately', ar: 'عدد أيام رمضان التي أُفطرت عمدًا' },
  daysHelp: {
    en: 'Only days you broke on purpose, without a valid excuse. Days missed through illness or travel are made up and don’t belong here.',
    ar: 'الأيام التي أفطرتها عمدًا دون عذر شرعي فقط. أما الأيام التي فاتت بسبب المرض أو السفر فتُقضى، ولا مكان لها هنا.',
  },
  methodLegend: { en: 'Give it as', ar: 'أُخرجها' },
  methodMoney: { en: 'Money', ar: 'نقدًا' },
  methodMoneyHint: { en: 'The cost of the food, in cash', ar: 'قيمة الطعام بالمال' },
  methodFeeding: { en: 'Food', ar: 'طعامًا' },
  methodFeedingHint: { en: 'Feeding poor people directly', ar: 'إطعام المساكين مباشرةً' },
  methodHelpTitle: { en: 'Can I give money instead of food?', ar: 'هل يجوز دفع المال بدل الطعام؟' },
  methodHelp: {
    en: 'Scholars differ on whether the value may be given in cash in place of the food. The choice is yours.',
    ar: 'اختلف العلماء في جواز دفع القيمة نقدًا بدلًا من الطعام. والاختيار لك.',
  },
  costLabel: { en: 'Cost of a day’s food for one person (USD)', ar: 'تكلفة طعام يوم لشخص واحد (بالدولار الأمريكي)' },
  costPlaceholder: { en: 'e.g. 8.00', ar: 'مثلًا 8.00' },
  costHelp: {
    en: 'What a day’s food costs where you live. We don’t suggest a figure: it is local, and only you know it.',
    ar: 'تكلفة طعام يوم واحد في بلدك. ولا نقترح رقمًا، لأنه رقم محلي لا يعرفه غيرك.',
  },

  // Result
  peopleToFeed: { en: 'People to feed', ar: 'عدد من يُطعَمون' },
  feedFormula: { en: '60 people × {days}', ar: '60 شخصًا عن كل يوم × {n}' },
  totalAmount: { en: 'Cost of feeding them', ar: 'تكلفة إطعامهم' },
  daysToFast: { en: 'Fasting alternative', ar: 'خيار الصيام' },
  orderNote: {
    en: 'Most schools hold that you may feed only if you genuinely cannot fast two consecutive months. See “The options for a deliberately broken fast” below.',
    ar: 'يرى أكثر المذاهب أنه لا يُنتقل إلى الإطعام إلا عند العجز حقًا عن صيام شهرين متتابعين. انظر «خيارات كفارة الإفطار المتعمَّد» أدناه.',
  },
  needCost: {
    en: 'Enter the cost of a day’s food for one person in step 2 to see the amount.',
    ar: 'أدخل تكلفة طعام يوم لشخص واحد في الخطوة 2 لترى المبلغ.',
  },
  needDays: { en: 'Enter the number of days in step 1.', ar: 'أدخل عدد الأيام في الخطوة 1.' },
  giveKaffarah: { en: 'Give kaffarah', ar: 'أخرج الكفارة' },
  formPrefilled: {
    en: 'The donation form opens with {amount} filled in, recorded as kaffarah.',
    ar: 'يُفتح نموذج التبرع وفيه مبلغ {amount}، مسجَّلًا على أنه كفارة.',
  },
  guidance: {
    en: 'This is guidance, not a religious ruling. For your own situation, ask a qualified scholar.',
    ar: 'هذا إرشاد عام وليس فتوى شرعية. وفي ما يخصّ حالتك، يُرجى سؤال عالم مؤهَّل.',
  },
  resultNote: {
    en: 'Based on the cost you entered, not a figure of ours. The missed day itself is still made up, in addition to the expiation.',
    ar: 'يعتمد هذا على التكلفة التي أدخلتها أنت، لا على رقم من عندنا. ويبقى قضاء اليوم الفائت واجبًا، إضافةً إلى الكفارة.',
  },

  // Explanations
  learnTitle: { en: 'How kaffarah works', ar: 'الكفارة: ما ينبغي أن تعرفه' },
  whatTitle: { en: 'What kaffarah is', ar: 'ما الكفارة' },
  learnLead: {
    en: 'When it is owed, the options, and how it is given.',
    ar: 'متى تجب، وما خياراتها، وكيف تُخرج.',
  },
  whatSummary: { en: 'An expiation for a deliberate breach, not a fee', ar: 'تكفير عن إخلال متعمَّد، لا رسم يُدفع' },
  whatP1: {
    en: 'Kaffarah is an expiation: something owed after an obligation has been broken on purpose. It is not a fee, it is not paid to any authority, and it cannot be paid in advance as permission to break something later. It applies in two cases: a Ramadan fast broken deliberately without a valid excuse, and an oath that was sworn and then not kept.',
    ar: 'الكفارة تكفير عن ذنب: ما يجب على من أخلّ بواجب عمدًا. فهي ليست رسمًا، ولا تُدفع لأي جهة رسمية، ولا يجوز دفعها مقدمًا ليُستباح بها الإخلال بالواجب لاحقًا. وتجب في حالتين: صوم يوم من رمضان أُفطر عمدًا بغير عذر شرعي، ويمين حلفها صاحبها ثم لم يبرّ بها.',
  },
  whatP2: {
    en: 'The two carry very different weights. The expiation for a broken oath is modest. The expiation for a deliberately broken fast is heavy, and it is meant to be: it reflects how serious the breach is held to be; it is not a price list. In the case of the fast, the expiation does not take the place of the missed day: the day itself is still made up.',
    ar: 'والحالتان متفاوتتان في الثقل تفاوتًا كبيرًا. فكفارة اليمين يسيرة، أما كفارة الإفطار المتعمَّد فثقيلة، وهي مقصودة أن تكون كذلك، فهي تعبير عن خطورة هذا الإخلال لا تسعيرة له. وفي حالة الصوم لا تقوم الكفارة مقام اليوم الفائت، بل يبقى قضاؤه واجبًا.',
  },
  optionsTitle: { en: 'The options for a deliberately broken fast', ar: 'خيارات كفارة الإفطار المتعمَّد' },
  optionsSummary: {
    en: 'Three options in a fixed order; the schools differ on how binding it is',
    ar: 'ثلاثة خيارات بترتيب محدد؛ واختلفت المذاهب في لزوم هذا الترتيب',
  },
  optionsIntro: {
    en: 'The sources set out three options in a fixed order, and the order matters to how most scholars read them:',
    ar: 'ذكرت النصوص ثلاثة خيارات بترتيب محدد، ولهذا الترتيب أثر في فهم أكثر العلماء لها:',
  },
  opt1Strong: { en: 'Freeing a slave.', ar: 'عتق رقبة.' },
  opt1: {
    en: 'Listed first in the texts, and without application today, which is why the discussion in practice starts at the second option.',
    ar: 'وهو المذكور أولًا في النصوص، ولا مجال لتطبيقه اليوم، ولذلك يبدأ النقاش عمليًا من الخيار الثاني.',
  },
  opt2Strong: { en: 'Fasting two consecutive months', ar: 'صيام شهرين متتابعين' },
  opt2: {
    en: ': about sixty days without a break. If the fast is interrupted without an excuse, the common position is that it starts again from the beginning.',
    ar: ': نحو ستين يومًا دون انقطاع. فإن انقطع التتابع بغير عذر، فالقول الشائع أنه يستأنف الصيام من أوله.',
  },
  opt3Strong: { en: 'Feeding sixty poor people', ar: 'إطعام ستين مسكينًا' },
  opt3: { en: 'for each day that was deliberately broken.', ar: 'عن كل يوم أُفطر عمدًا.' },
  orderStrong: { en: 'The schools differ on how binding that order is.', ar: 'واختلفت المذاهب في مدى لزوم هذا الترتيب.' },
  orderRest: {
    en: ' Most hold that the options are strictly in order, so that you move to feeding only if you genuinely cannot fast two consecutive months; on that reading, someone able to fast may not simply choose to pay. Others treat the three as a free choice. The schools also differ on what makes the expiation due in the first place (some limit it to intercourse during a fasting day, others extend it to eating or drinking on purpose) and on the amount of food owed per person, usually given as a mudd or half a sa’ of the local staple. This page does not rule on any of that.',
    ar: ' فأكثرهم يرون أن الخيارات مرتّبة ترتيبًا لازمًا، فلا يُنتقل إلى الإطعام إلا لمن عجز حقًا عن صيام شهرين متتابعين؛ وعلى هذا القول لا يجوز للقادر على الصيام أن يختار الدفع. ويرى آخرون أن المكفِّر مخيَّر بين الثلاثة. واختلفت المذاهب كذلك في موجب الكفارة أصلًا — فبعضهم يقصرها على الجماع في نهار الصوم، وبعضهم يمدّها إلى الأكل أو الشرب عمدًا — وفي مقدار الطعام الواجب لكل مسكين، ويُذكر عادةً بأنه مُدّ أو نصف صاع من القوت الغالب. ولا ترجّح هذه الصفحة في شيء من ذلك.',
  },
  oathP: {
    en: 'A broken oath is a separate and much lighter matter: feeding ten poor people, or clothing them, or freeing a slave, and only where none of those is possible, fasting three days.',
    ar: 'أما الحنث في اليمين فأمر مستقل وأخفّ بكثير: إطعام عشرة مساكين، أو كسوتهم، أو عتق رقبة، فإن تعذّر ذلك كله فصيام ثلاثة أيام.',
  },
  exampleTitle: { en: 'A worked example', ar: 'مثال تطبيقي' },
  exampleSummary: {
    en: 'Feeding sixty people, at a made-up $5 each',
    ar: 'إطعام ستين شخصًا، بتكلفة مفترضة قدرها {price} للشخص',
  },
  exampleNote: {
    en: 'Illustrative only. The cost below is a round, made-up number to show the arithmetic; it is not a price we are quoting. Use your own local cost in the calculator.',
    ar: 'للتوضيح فقط. التكلفة أدناه رقم مفترض اختير لبيان طريقة الحساب، وليست سعرًا نقترحه. استخدم تكلفتك المحلية في الحاسبة.',
  },
  exampleIntro: {
    en: 'Suppose one day of Ramadan was broken deliberately, feeding is the option that applies to you, and a day’s food for one person costs $5 where you live.',
    ar: 'لنفترض أن يومًا من رمضان أُفطر عمدًا، وأن الإطعام هو الخيار الذي ينطبق عليك، وأن طعام يوم لشخص واحد يكلف {price} في بلدك على سبيل المثال.',
  },
  exampleOneLabel: { en: 'For one day broken:', ar: 'عن يوم واحد:' },
  exampleOne: { en: '60 people × $5 = $300.', ar: '60 شخصًا × {price} = {one}.' },
  exampleTwoLabel: { en: 'For two days broken:', ar: 'عن يومين:' },
  exampleTwo: {
    en: '120 people × $5 = $600. The expiation is counted per day, not once for the month.',
    ar: '120 شخصًا × {price} = {two}، فالكفارة تُحسب عن كل يوم، لا مرة واحدة عن الشهر.',
  },
  exampleAlsoLabel: { en: 'And in addition:', ar: 'وفوق ذلك:' },
  exampleAlso: {
    en: 'the missed day or days are made up by fasting them later. The expiation does not replace them.',
    ar: 'يُقضى اليوم أو الأيام الفائتة بصيامها لاحقًا، ولا تقوم الكفارة مقامها.',
  },
  exampleOutro: {
    en: 'How much food counts as feeding one person also differs between schools (a mudd, or half a sa’, of the local staple are the measures usually given), so an honest version of this sum is always local and always approximate.',
    ar: 'ومقدار الطعام الذي يُعدّ إطعامًا لشخص واحد تختلف فيه المذاهب أيضًا — والمقداران المذكوران عادةً مُدّ أو نصف صاع من القوت الغالب — لذا فالحساب الصادق هنا محلي دائمًا وتقريبي دائمًا.',
  },
  giveTitle: { en: 'How it is given', ar: 'كيف تُخرج' },
  giveSummary: { en: 'To the poor and needy, recorded apart from zakat', ar: 'للفقراء والمساكين، وتُسجَّل منفصلة عن الزكاة' },
  giveP1: {
    en: 'Where feeding applies, the food goes to the poor and needy, who are also entitled to receive zakat, and not to your own dependents, whose support is already your responsibility. The sources give sixty different people; scholars differ on whether one person may be fed sixty times instead, and many hold that they may not, because reaching many people is part of the purpose.',
    ar: 'إذا كان الإطعام هو الخيار الواجب، فالطعام للفقراء والمساكين — وهم أنفسهم من مستحقي الزكاة — لا لمن تعولهم، فنفقتهم واجبة عليك أصلًا. والعدد المذكور في النصوص ستون شخصًا مختلفون؛ واختلف العلماء في جواز إطعام شخص واحد ستين مرة بدلًا من ذلك، وكثير منهم على المنع، لأن تعميم النفع جزء من المقصود.',
  },
  giveP2: {
    en: 'Kaffarah is kept separate from zakat in a charity’s accounts, even though the people who receive them overlap, because they fulfill different obligations. Giving through us from this page records it as kaffarah.',
    ar: 'وتُفصل أموال الكفارة عن أموال الزكاة في حسابات الجمعية الخيرية، وإن تداخلت أصناف المستحقين، لأن كلًّا منهما تبرأ به الذمة من واجب مختلف. وما تُخرجه عن طريقنا من هذه الصفحة يُسجَّل على أنه كفارة.',
  },
  zakatLink: {
    en: 'Zakat on wealth is a separate obligation: work it out here',
    ar: 'زكاة المال فريضة مستقلة، احسبها هنا',
  },
  faqTitle: { en: 'Common questions', ar: 'أسئلة شائعة' },

  // FAQ
  faq1Q: { en: 'What is kaffarah?', ar: 'ما الكفارة؟' },
  faq1A: {
    en: 'Kaffarah is an expiation: something owed when a religious obligation has been broken deliberately, not simply missed. The two cases people meet most often are a Ramadan fast broken on purpose without a valid excuse, and an oath sworn and then not kept. It is not a fine paid to an authority, and it is not a way of buying an exemption in advance. It is owed afterwards, and for a fast it comes in addition to making up the day, not instead of it.',
    ar: 'الكفارة تكفير عن ذنب: ما يجب على من أخلّ بواجب ديني عمدًا، لا مجرد أنه فاته. وأكثر الحالتين وقوعًا: صوم يوم من رمضان أُفطر عمدًا بغير عذر شرعي، ويمين حُلفت ثم لم يُبرّ بها. وهي ليست غرامة تُدفع لأي جهة، ولا وسيلة لشراء رخصة مسبقة، بل تجب بعد وقوع الإخلال، وفي حالة الصوم تُضاف إلى قضاء اليوم ولا تحل محله.',
  },
  faq2Q: { en: 'When do I owe kaffarah rather than just making up a fast?', ar: 'متى تجب عليّ الكفارة لا مجرد القضاء؟' },
  faq2A: {
    en: 'The dividing line is intent. A fast broken on purpose, without a valid excuse, when you were obliged to keep it, is the case the expiation was prescribed for. A fast missed or broken for a reason the Shariah recognizes (illness, travel, pregnancy, menstruation, genuine forgetfulness) is made up later, and nothing more is owed. The schools differ on exactly which deliberate acts make it due: some limit it to intercourse during a fasting day, others extend it to eating or drinking on purpose. Where your own case falls is worth asking a scholar about rather than deciding from a web page.',
    ar: 'الفيصل هو العمد. فالصوم الذي يُفطر فيه المرء عمدًا بغير عذر شرعي، وهو مطالب بصيامه، هو الحالة التي شُرعت لها الكفارة؛ أما الصوم الذي يفوت أو يُفطر فيه لعذر يعتبره الشرع — كالمرض، أو السفر، أو الحمل، أو الحيض، أو النسيان الحقيقي — فيُقضى لاحقًا ولا شيء غير ذلك. واختلفت المذاهب في الأفعال المتعمَّدة الموجبة للكفارة: فبعضهم يقصرها على الجماع في نهار الصوم، وبعضهم يمدّها إلى الأكل أو الشرب عمدًا. والأولى أن تعرض حالتك على عالم بدل أن تحكم فيها من صفحة على الإنترنت.',
  },
  faq3Q: { en: 'How much is the kaffarah for a broken fast?', ar: 'كم تبلغ كفارة الإفطار المتعمَّد؟' },
  faq3A: {
    en: 'The sources set out options in order rather than a single amount: freeing a slave, then fasting two consecutive months, then feeding sixty poor people, and not every school reads the conditions and the order the same way. Most hold that the options are strictly in order, so that you move to feeding only if you genuinely cannot fast two months without a break; others treat them as a choice. The amount of food per person also differs by school, usually given as a mudd or half a sa’ of the local staple, so the dollar amount depends entirely on local food prices.',
    ar: 'ذكرت النصوص خيارات مرتّبة لا مبلغًا واحدًا: عتق رقبة، ثم صيام شهرين متتابعين، ثم إطعام ستين مسكينًا — ولا تقرأ المذاهب كلها شروطها وترتيبها قراءة واحدة. فأكثرهم يرون أن الخيارات مرتّبة ترتيبًا لازمًا، فلا يُنتقل إلى الإطعام إلا لمن عجز حقًا عن صيام شهرين متتابعين دون انقطاع؛ ويرى آخرون أنها على التخيير. ويختلف مقدار الطعام لكل مسكين باختلاف المذهب أيضًا، ويُذكر عادةً بأنه مُدّ أو نصف صاع من القوت الغالب، فالمبلغ بالدولار يتوقف كليًا على أسعار الطعام المحلية.',
  },
  faq4Q: { en: 'What is the kaffarah for a broken oath?', ar: 'ما كفارة الحنث في اليمين؟' },
  faq4A: {
    en: 'A broken oath carries a different and much lighter expiation than a broken fast: feeding ten poor people, or clothing them, or freeing a slave, and only if none of those is possible, fasting three days. The ten are fed with the kind of food you usually give your own family, so again the cash amount follows local prices. Not every statement counts as an oath here: scholars distinguish a deliberate, binding oath from a casual turn of phrase, and they differ over exactly where that line falls.',
    ar: 'للحنث في اليمين كفارة مختلفة وأخفّ بكثير من كفارة الإفطار: إطعام عشرة مساكين، أو كسوتهم، أو عتق رقبة، فإن تعذّر ذلك كله فصيام ثلاثة أيام. ويكون إطعام العشرة من الطعام المتوسط الذي تُطعمه أهلك عادةً، فالمبلغ النقدي هنا أيضًا يتبع الأسعار المحلية. وليس كل كلام يُعدّ يمينًا في هذا الباب، فالعلماء يفرّقون بين اليمين المقصودة المنعقدة وبين ما يجري على اللسان عادةً، ويختلفون في موضع الحدّ بينهما بالتحديد.',
  },
  faq5Q: { en: 'Can I pay the money instead of feeding people?', ar: 'هل يجوز دفع المال بدلًا من إطعام الناس؟' },
  faq5A: {
    en: 'Scholars differ. Many hold that the value may be given in cash and used to buy and hand out the food, because the obligation is to feed people and money is simply the means; this is how most charities, including this one, handle it. Others hold that the expiation was specified as feeding and should be given as feeding, so that what reaches the person is a meal, not a transfer. We don’t rule between them. Note that the question only arises once feeding is the option that applies to you, which, if the options are in order, is not the first option for a broken fast.',
    ar: 'اختلف العلماء. فكثير منهم يرون جواز دفع القيمة نقدًا لتُشترى بها الأطعمة وتُوزَّع، لأن الواجب إطعام الناس، والمال وسيلة إليه؛ وعلى هذا تعمل أكثر الجمعيات الخيرية، ومنها جمعيتنا. ويرى آخرون أن الكفارة نُصّ عليها إطعامًا فتُؤدّى إطعامًا، بحيث يصل إلى المستحق طعام لا تحويل مالي. ونحن لا نرجّح بين القولين. ولاحظ أن هذه المسألة لا تُطرح إلا إذا كان الإطعام هو الخيار الذي ينطبق عليك، وهو على القول بالترتيب ليس الخيار الأول في كفارة الإفطار.',
  },
  faq6Q: { en: 'Do I owe kaffarah if I missed a fast because I was ill?', ar: 'هل تجب عليّ الكفارة إن أفطرت بسبب المرض؟' },
  faq6A: {
    en: 'No, and this is the most important thing on this page. A fast missed or broken because of illness, or because you were traveling, is made up day for day once you are able, and no expiation is owed on top of it. If an illness is chronic and you are not expected to be able to fast at all, the position usually taught is that fidya is given instead: feeding one poor person for each missed day, a far smaller obligation than kaffarah. People sometimes arrive at this calculator convinced they owe sixty days of fasting for a week of flu. They don’t.',
    ar: 'لا، وهذا أهم ما في هذه الصفحة. فالصوم الذي يفوت أو يُفطر فيه بسبب المرض، أو بسبب السفر، يُقضى يومًا بيوم عند الاستطاعة، ولا كفارة فوق ذلك. وإن كان المرض مزمنًا لا يُرجى معه القدرة على الصيام أصلًا، فالقول الذي يُدرَّس عادةً أن الواجب الفدية بدلًا منه، وهي إطعام مسكين واحد عن كل يوم فات، وهي أخفّ بكثير من الكفارة. وقد يصل بعض الناس إلى هذه الحاسبة وهم مقتنعون أن عليهم صيام ستين يومًا بسبب أسبوع من الإنفلونزا؛ وليس عليهم ذلك.',
  },

  // Structured data
  webAppDescription: {
    en: 'A free kaffarah calculator for a deliberately broken fast: enter the days and the local cost of feeding one person, and see the amount.',
    ar: 'حاسبة مجانية للكفارة الواجبة على من أفطر في رمضان عمدًا: أدخل عدد الأيام وتكلفة إطعام شخص واحد في بلدك، لتعرف المبلغ.',
  },
  howToName: { en: 'How to work out your kaffarah', ar: 'كيف تحسب الكفارة' },
  howToDescription: {
    en: 'Four steps from a deliberately broken fast to the expiation owed for it, and how to tell when none is owed at all.',
    ar: 'أربع خطوات من الإفطار المتعمَّد إلى الكفارة الواجبة فيه، ومعرفة متى لا تجب كفارة أصلًا.',
  },
  step1Name: { en: 'Check that kaffarah is what you owe', ar: 'تحقّق من أن الواجب عليك هو الكفارة' },
  step1Text: {
    en: 'A fast missed through illness or travel is made up, not expiated. Kaffarah is for a fast broken deliberately, without a valid excuse.',
    ar: 'الصوم الذي فات بسبب المرض أو السفر يُقضى ولا كفارة فيه. والكفارة لمن أفطر عمدًا بغير عذر شرعي.',
  },
  step2Name: { en: 'Count the days', ar: 'عُدّ الأيام' },
  step2Text: {
    en: 'The expiation is counted for each day broken deliberately, not once for the whole of Ramadan.',
    ar: 'تُحسب الكفارة عن كل يوم أُفطر عمدًا، لا مرة واحدة عن رمضان كله.',
  },
  step3Name: { en: 'Take the options in order', ar: 'التزم بترتيب الخيارات' },
  step3Text: {
    en: 'The sources give freeing a slave, then fasting two consecutive months, then feeding sixty poor people. Most schools read them as strictly in order; some treat them as a choice.',
    ar: 'ذكرت النصوص عتق رقبة، ثم صيام شهرين متتابعين، ثم إطعام ستين مسكينًا. وأكثر المذاهب على أنها مرتّبة ترتيبًا لازمًا، وبعضها على التخيير.',
  },
  step4Name: { en: 'Cost the feeding option locally', ar: 'احسب تكلفة الإطعام محليًا' },
  step4Text: {
    en: 'Sixty people fed per day broken, at the cost of a day’s food where you live. Make up the missed day itself as well.',
    ar: 'إطعام ستين شخصًا عن كل يوم أُفطر، بتكلفة طعام يوم في بلدك. واقضِ اليوم الفائت نفسه كذلك.',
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

const KaffarahCalculator = () => {
  const t = useT()
  const locale = useLocale()
  const fmt = useFormat()
  const [daysInput, setDaysInput] = useState('1')
  const [costInput, setCostInput] = useState('')
  const [calculationMethod, setCalculationMethod] = useState<'feeding' | 'monetary'>('monetary')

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

  const daysNumber = Number(daysInput)
  const daysValid = daysInput.trim() !== '' && Number.isInteger(daysNumber) && daysNumber >= 1
  const daysMissed = daysValid ? daysNumber : 0
  const cost = Number(costInput)
  const hasCost = costInput.trim() !== '' && Number.isFinite(cost) && cost > 0

  const peopleToFeed = daysMissed * PEOPLE_PER_DAY
  const totalAmount = hasCost ? peopleToFeed * cost : null
  // Two consecutive months, taken as sixty days, for each day broken.
  const daysToFast = daysMissed * PEOPLE_PER_DAY

  const dollars = (n: number) => fmt.money(Math.round(n * 100), { decimals: true })
  const daysInFormula = (n: number) =>
    locale === 'en'
      ? `${n} ${n === 1 ? 'day' : 'days'}`
      : fmt.plural(n, { one: 'يوم واحد', two: 'يومين', few: '{count} أيام', many: '{count} يومًا', other: '{count} يوم' })
  const daysCount = (n: number) =>
    locale === 'en'
      ? `${n} days`
      : fmt.plural(n, { one: 'يوم واحد', two: 'يومان', few: '{count} أيام', many: '{count} يومًا', other: '{count} يوم' })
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
      { name: t(C.kaffarahCalculator), path: `${prefix}/kaffarah-calculator` },
    ]),
    getFaqJsonLd(faqs),
    getWebApplicationJsonLd({
      name: t(C.kaffarahCalculator),
      description: t(M.webAppDescription),
      path: `${prefix}/kaffarah-calculator`,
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
  const exampleVars = { price: fmt.money(500), one: fmt.money(30000), two: fmt.money(60000) }

  const methods = [
    { value: 'monetary' as const, label: M.methodMoney, hint: M.methodMoneyHint },
    { value: 'feeding' as const, label: M.methodFeeding, hint: M.methodFeedingHint },
  ]

  const headlineIsMoney = calculationMethod === 'monetary' && totalAmount !== null

  return (
    <div className="bg-white">
      <SEOHead title={title} description={t(M.seoDescription)} canonicalPath="/kaffarah-calculator" jsonLd={jsonLd} />

      <PageHeader
        title={title}
        crumbs={[{ to: '/zakat-education', label: t(C.zakat) }]}
        crumbLabel={t(C.kaffarahCalculator)}
        description={t(M.lead)}
      />

      <div className="section-container py-10 sm:py-14">
        {/* What it is NOT: the most important thing on the page, so it stays
            open, directly above the tool. */}
        <section className="alert-warning mb-8 block p-5 text-base sm:p-6 lg:max-w-[calc(100%-27rem)]" aria-labelledby="kaffarah-not">
          <h2 id="kaffarah-not" className="mb-2 flex items-center gap-2 font-heading text-lg font-semibold text-amber-900">
            <AlertCircle className="h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
            {t(M.notTitle)}
          </h2>
          <p className="leading-relaxed text-amber-900">
            {t(M.notBefore)}
            <strong>{t(M.notStrong)}</strong>
            {t(M.notAfter)}
          </p>
        </section>

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_24rem] xl:gap-12">
          <form className="space-y-6" onSubmit={(e) => e.preventDefault()}>
            <section className="card sm:p-8" aria-labelledby="kaffarah-step-1">
              <StepHeading n={step(1)} label={t(M.stepOf, { n: step(1) })} id="kaffarah-step-1" title={t(M.step1Title)} />
              <div className="mt-6 max-w-xs">
                <label htmlFor="kaffarah-days" className="label">{t(M.daysLabel)}</label>
                <input
                  id="kaffarah-days"
                  type="number"
                  min="1"
                  step="1"
                  inputMode="numeric"
                  value={daysInput}
                  onChange={(e) => setDaysInput(e.target.value)}
                  aria-invalid={!daysValid}
                  aria-describedby="kaffarah-days-help"
                  className="input-field"
                />
              </div>
              {!daysValid && daysInput.trim() !== '' ? (
                <p id="kaffarah-days-help" className="field-error" role="alert">
                  <AlertCircle className="h-4 w-4" aria-hidden="true" />
                  {t(M.invalidDays)}
                </p>
              ) : (
                <p id="kaffarah-days-help" className="help-text">{t(M.daysHelp)}</p>
              )}
            </section>

            <section className="card sm:p-8" aria-labelledby="kaffarah-step-2">
              <StepHeading n={step(2)} label={t(M.stepOf, { n: step(2) })} id="kaffarah-step-2" title={t(M.step2Title)} />
              <p className="mt-3 text-sm text-gray-600">{t(M.formIntro)}</p>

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
                <label htmlFor="kaffarah-cost" className="label">{t(M.costLabel)}</label>
                <div className="relative">
                  <span className="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3.5 text-sm text-gray-500">$</span>
                  <input
                    id="kaffarah-cost"
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={costInput}
                    onChange={(e) => setCostInput(e.target.value)}
                    placeholder={t(M.costPlaceholder)}
                    aria-describedby="kaffarah-cost-help"
                    className="input-field ps-8"
                  />
                </div>
              </div>
              <p id="kaffarah-cost-help" className="help-text">{t(M.costHelp)}</p>
            </section>
          </form>

          <aside className="space-y-4 lg:sticky lg:top-24">
            <section
              aria-labelledby="kaffarah-result"
              className="overflow-hidden rounded-2xl border border-gray-200/80 bg-white shadow-[0_12px_32px_-16px_rgba(14,18,50,0.25)]"
            >
              <div className="flex items-center gap-3 border-b border-gray-100 px-6 py-4">
                <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-900 text-sm font-semibold text-white">
                  {step(3)}
                </span>
                <h2 id="kaffarah-result" className="text-xl font-semibold text-primary-950">{t(M.step3Title)}</h2>
              </div>

              <div className="space-y-4 px-6 py-5" aria-live="polite">
                {!daysValid ? (
                  <p className="text-sm text-gray-600">{t(M.needDays)}</p>
                ) : (
                  <>
                    <div className="rounded-xl bg-sand-50 px-4 py-4 ring-1 ring-sand-200">
                      <p className="text-sm font-medium text-gray-600">{headlineIsMoney ? t(M.totalAmount) : t(M.peopleToFeed)}</p>
                      <p className="mt-1 font-heading text-4xl font-semibold text-primary-950 tabular-nums">
                        {headlineIsMoney && totalAmount !== null ? dollars(totalAmount) : fmt.number(peopleToFeed)}
                      </p>
                      <p className="mt-1 text-sm text-gray-600">{t(M.feedFormula, { days: daysInFormula(daysMissed), n: fmt.number(daysMissed) })}</p>
                    </div>

                    <dl className="divide-y divide-gray-100 text-sm">
                      {headlineIsMoney ? (
                        <div className="flex items-baseline justify-between gap-4 py-2">
                          <dt className="text-gray-600">{t(M.peopleToFeed)}</dt>
                          <dd className="font-semibold text-gray-900 tabular-nums">{fmt.number(peopleToFeed)}</dd>
                        </div>
                      ) : totalAmount !== null ? (
                        <div className="flex items-baseline justify-between gap-4 py-2">
                          <dt className="text-gray-600">{t(M.totalAmount)}</dt>
                          <dd className="font-semibold text-gray-900 tabular-nums">{dollars(totalAmount)}</dd>
                        </div>
                      ) : null}
                      <div className="flex items-baseline justify-between gap-4 py-2">
                        <dt className="text-gray-600">{t(M.daysToFast)}</dt>
                        <dd className="font-semibold text-gray-900 tabular-nums">{daysCount(daysToFast)}</dd>
                      </div>
                    </dl>
                    <p className="text-xs text-gray-600">{t(M.orderNote)}</p>

                    {totalAmount === null && (
                      <p className="alert-info">
                        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{t(M.needCost)}</span>
                      </p>
                    )}

                    {totalAmount !== null && (
                      <>
                        {/* The purpose keeps kaffarah money recorded apart from
                            zakat (see "How it is given"). */}
                        <Link
                          to={`/donate?purpose=Kaffarah&amount=${totalAmount.toFixed(2)}`}
                          className="btn-primary btn-lg w-full gap-2"
                        >
                          {t(M.giveKaffarah)}
                          <ArrowRight className="h-5 w-5" aria-hidden="true" />
                        </Link>
                        <p className="text-center text-xs text-gray-500">{t(M.formPrefilled, { amount: dollars(totalAmount) })}</p>
                        <p className="text-xs text-gray-500">{t(M.resultNote)}</p>
                      </>
                    )}
                  </>
                )}
              </div>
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
            <section aria-labelledby="kaffarah-learn" className="space-y-3">
              <h2 id="kaffarah-learn" className="section-title">{t(M.learnTitle)}</h2>
              <p className="section-lead !mt-1 pb-3">{t(M.learnLead)}</p>

              <Disclosure title={t(M.whatTitle)} summary={t(M.whatSummary)}>
                <p className={PROSE}>{t(M.whatP1)}</p>
                <p className={PROSE}>{t(M.whatP2)}</p>
              </Disclosure>

              <Disclosure title={t(M.optionsTitle)} summary={t(M.optionsSummary)}>
                <p className={PROSE}>{t(M.optionsIntro)}</p>
                <ol className="list-inside list-decimal space-y-3 text-gray-700">
                  <li>
                    <strong>{t(M.opt1Strong)}</strong> {t(M.opt1)}
                  </li>
                  <li>
                    <strong>{t(M.opt2Strong)}</strong>
                    {t(M.opt2)}
                  </li>
                  <li>
                    <strong>{t(M.opt3Strong)}</strong> {t(M.opt3)}
                  </li>
                </ol>
                <p className={PROSE}>
                  <strong>{t(M.orderStrong)}</strong>
                  {t(M.orderRest)}
                </p>
                <p className={PROSE}>{t(M.oathP)}</p>
              </Disclosure>

              {/* Withheld whenever the page is withholding dollar figures, on
                  the same rule as /nisab and /zakat-calculator. */}
              {showFigure && (
                <Disclosure title={t(M.exampleTitle)} summary={t(M.exampleSummary, exampleVars)}>
                  <div className="flex items-start gap-3 rounded-lg border border-gray-200 bg-gray-50 p-4">
                    <Info className="mt-0.5 h-5 w-5 shrink-0 text-gray-500" aria-hidden="true" />
                    <p className="text-sm text-gray-600">{t(M.exampleNote)}</p>
                  </div>
                  <p className={PROSE}>{t(M.exampleIntro, exampleVars)}</p>
                  <ul className="space-y-2 text-gray-700">
                    <li>
                      <strong>{t(M.exampleOneLabel)}</strong> {t(M.exampleOne, exampleVars)}
                    </li>
                    <li>
                      <strong>{t(M.exampleTwoLabel)}</strong> {t(M.exampleTwo, exampleVars)}
                    </li>
                    <li>
                      <strong>{t(M.exampleAlsoLabel)}</strong> {t(M.exampleAlso)}
                    </li>
                  </ul>
                  <p className={PROSE}>{t(M.exampleOutro)}</p>
                </Disclosure>
              )}

              <Disclosure title={t(M.giveTitle)} summary={t(M.giveSummary)}>
                <p className={PROSE}>{t(M.giveP1)}</p>
                <p className={PROSE}>{t(M.giveP2)}</p>
                <Link to="/zakat-calculator" className="link inline-flex items-center gap-1.5">
                  {t(M.zakatLink)}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Disclosure>
            </section>

            <section aria-labelledby="kaffarah-faq">
              <h2 id="kaffarah-faq" className="section-title mb-6">{t(M.faqTitle)}</h2>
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

export default KaffarahCalculator
