/**
 * /faq — the questions donors and applicants actually ask, grouped, each
 * answer folded (<Disclosure>) so the page stays light.
 *
 * Answers state only what the site does. Where the same question is answered
 * elsewhere (the home page's FAQ, the sponsorship page's FAQ and promises), the
 * facts here are the same; keep them in step if either changes. The answers
 * are plain text so the FAQPage JSON-LD carries exactly what the page shows.
 */
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import Disclosure from '../components/ui/Disclosure'
import { getFaqJsonLd } from '../utils/seo'
import { ORG } from '../utils/org'
import { defineMessages, useT, type Message } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  seoTitle: { en: 'Questions and answers', ar: 'أسئلة وأجوبة' },
  seoDescription: {
    en: 'Answers about giving to MyZakat: receipts and tax deductions, how zakat is handled, sponsorship, how projects are chosen and checked, and how to apply for help.',
    ar: 'إجابات عن التبرع عبر MyZakat: الإيصالات والخصم الضريبي، وكيف نتعامل مع الزكاة، والكفالة، وكيف نختار المشاريع ونتابعها، وكيف تطلب الدعم.',
  },
  title: { en: 'Questions and answers', ar: 'أسئلة وأجوبة' },
  lead: {
    en: 'Straight answers to the questions donors and applicants ask us most.',
    ar: 'إجابات واضحة عن أكثر الأسئلة التي يطرحها علينا المتبرعون وطالبو الدعم.',
  },
  jumpTo: { en: 'Topics', ar: 'المواضيع' },
  notAnswered: { en: 'Your question isn’t here?', ar: 'لم تجد سؤالك هنا؟' },
  notAnsweredBody: {
    en: 'Write to us and a member of our team will reply.',
    ar: 'راسلنا، وسيردّ عليك أحد أعضاء فريقنا.',
  },
  contactUs: { en: 'Contact us', ar: 'تواصل معنا' },

  // Groups
  gGiving: { en: 'Giving and receipts', ar: 'التبرع والإيصالات' },
  gZakat: { en: 'Zakat', ar: 'الزكاة' },
  gSponsor: { en: 'Sponsorship', ar: 'الكفالة' },
  gProjects: { en: 'Projects and transparency', ar: 'المشاريع والشفافية' },
  gApply: { en: 'Applying for help', ar: 'طلب الدعم' },

  // Giving and receipts
  howGiveQ: { en: 'How do I donate?', ar: 'كيف أتبرّع؟' },
  howGiveA: {
    en: 'On the donate page, choose a project or give where the need is greatest, enter an amount, and choose to give once, every month or every year. You then pay by card on Stripe’s secure payment page.',
    ar: 'في صفحة التبرع، اختر مشروعًا أو تبرّع حيث تشتد الحاجة، ثم أدخل المبلغ واختر أن تتبرع مرة واحدة أو كل شهر أو كل سنة، وبعدها تدفع بالبطاقة في صفحة الدفع الآمنة التابعة لـ Stripe.',
  },
  costQ: { en: 'Does MyZakat keep part of my donation for its running costs?', ar: 'هل تقتطع MyZakat جزءًا من تبرعي لمصاريفها التشغيلية؟' },
  costA: {
    en: 'No. 100% of your donation goes to people in need. We keep nothing from your gift for salaries, rent or any other running cost.',
    ar: 'لا. يذهب 100% من تبرعك إلى المحتاجين، ولا نقتطع منه شيئًا للرواتب أو الإيجار أو أي مصاريف تشغيلية أخرى.',
  },
  safeQ: { en: 'Is it safe to pay online?', ar: 'هل الدفع عبر الإنترنت آمن؟' },
  safeA: {
    en: 'Yes. Payments are processed by Stripe. You enter your card details on Stripe’s payment page, and MyZakat never stores them.',
    ar: 'نعم. تتم معالجة المدفوعات عبر Stripe، فتُدخل بيانات بطاقتك في صفحة الدفع التابعة لها، ولا تحتفظ MyZakat بها أبدًا.',
  },
  taxQ: { en: 'Is my donation tax-deductible?', ar: 'هل يُخصم تبرعي من الضرائب؟' },
  taxA: {
    en: 'MyZakat is the public name of {legalName}, a 501(c)(3) tax-exempt nonprofit (EIN {ein}). Your donation may be tax-deductible as allowed by law, and you receive a receipt for your records.',
    ar: 'MyZakat هو الاسم العام لمؤسسة توزيع الزكاة ({legalName})، وهي مؤسسة غير ربحية معفاة من الضرائب وفق البند ⁦501(c)(3)⁩ (الرقم الضريبي {ein}). قد يكون تبرعك قابلًا للخصم الضريبي في حدود ما يسمح به القانون، ويصلك إيصال لسجلاتك.',
  },
  receiptQ: { en: 'When do I get my receipt?', ar: 'متى يصلني الإيصال؟' },
  receiptA: {
    en: 'By email, as soon as your payment goes through, and again for every monthly or yearly payment. It shows our legal name and EIN, and states that no goods or services were provided in exchange for your gift.',
    ar: 'يصلك بالبريد الإلكتروني فور إتمام الدفع، ثم مع كل دفعة شهرية أو سنوية. ويتضمن اسمنا القانوني ورقمنا الضريبي، وينصّ على أنك لم تحصل على أي سلع أو خدمات مقابل تبرعك.',
  },
  accountQ: { en: 'Can I see all my donations in one place?', ar: 'هل يمكنني الاطلاع على جميع تبرعاتي في مكان واحد؟' },
  accountA: {
    en: 'Yes. Create a free account with the email address you give with. Your donations then appear under My donations, where you can download a certificate for each one.',
    ar: 'نعم. أنشئ حسابًا مجانيًا بالبريد الإلكتروني الذي تتبرع به، فتظهر تبرعاتك في صفحة «تبرعاتي»، ويمكنك منها تنزيل شهادة لكل تبرع.',
  },
  cancelQ: { en: 'How do I change or cancel a monthly donation?', ar: 'كيف أعدّل تبرعي الشهري أو ألغيه؟' },
  cancelA: {
    en: 'From My donations in your account, or by contacting us. Changes take effect before the next scheduled payment.',
    ar: 'من صفحة «تبرعاتي» في حسابك، أو بالتواصل معنا، ويسري التغيير قبل موعد الدفعة التالية.',
  },
  refundQ: { en: 'Can I get a refund?', ar: 'هل يمكنني استرداد تبرعي؟' },
  refundA: {
    en: 'Donations are generally final, but we consider refunds for duplicate donations, processing errors and unauthorized payments. Email {email} within 30 days of the donation, with your receipt and the reason.',
    ar: 'التبرعات نهائية في العادة، لكننا ننظر في طلبات الاسترداد عند تكرار التبرع خطأً، أو وقوع خطأ في المعالجة، أو الدفع دون إذن صاحب البطاقة. راسلنا على {email} خلال 30 يومًا من تاريخ التبرع، مرفقًا الإيصال وسبب الطلب.',
  },

  // Zakat
  whatZakatQ: { en: 'What is zakat?', ar: 'ما هي الزكاة؟' },
  whatZakatA: {
    en: 'Zakat is one of the five pillars of Islam: an obligatory yearly payment of 2.5% of qualifying wealth, given to eligible recipients, including the poor and the needy.',
    ar: 'الزكاة ركن من أركان الإسلام الخمسة، وهي فريضة سنوية مقدارها 2.5% من المال الذي تجب فيه الزكاة، تُصرف لمستحقيها، ومنهم الفقراء والمساكين.',
  },
  calcQ: { en: 'How do I calculate my zakat?', ar: 'كيف أحسب زكاتي؟' },
  calcA: {
    en: 'Use our zakat calculator: enter your savings, gold, silver, investments and business assets, and what you owe now. If the total reaches the nisab, it applies the 2.5% rate.',
    ar: 'استخدم حاسبة الزكاة لدينا: أدخل مدخراتك وما تملكه من ذهب وفضة واستثمارات وأصول تجارية، وما عليك من ديون حالّة، فإذا بلغ المجموع النصاب طبّقت الحاسبة نسبة 2.5%.',
  },
  nisabQ: { en: 'What is the nisab?', ar: 'ما هو النصاب؟' },
  nisabA: {
    en: 'The minimum wealth at which zakat becomes due: the value of 87.48 grams of gold or 612.36 grams of silver. It moves with metal prices, so our nisab page shows today’s figures in dollars.',
    ar: 'هو الحد الأدنى من المال الذي تجب فيه الزكاة، ويساوي قيمة 87.48 غرامًا من الذهب أو 612.36 غرامًا من الفضة. ولأنه يتغير بتغير أسعار المعادن، تعرض صفحة النصاب لدينا قيمته اليوم بالدولار.',
  },
  diffQ: { en: 'What is the difference between zakat and sadaqah?', ar: 'ما الفرق بين الزكاة والصدقة؟' },
  diffA: {
    en: 'Zakat is obligatory, with set rules on how much is due and who may receive it. Sadaqah is voluntary charity: any amount, at any time, for any good cause.',
    ar: 'الزكاة فريضة لها أحكام محددة في مقدارها ومستحقيها، أما الصدقة فعطاء تطوعي بأي مبلغ وفي أي وقت ولأي وجه من وجوه الخير.',
  },
  markZakatQ: { en: 'How do I make sure my donation is used as zakat?', ar: 'كيف أتأكد من صرف تبرعي زكاةً؟' },
  markZakatA: {
    en: 'Tick “This is my zakat” on the donate page. We then give your donation only to people eligible to receive zakat.',
    ar: 'اختر «هذا التبرع من زكاتي» في صفحة التبرع، وعندها لا نصرف تبرعك إلا لمستحقي الزكاة.',
  },
  fitrQ: { en: 'Can I pay zakat al-fitr or kaffarah through MyZakat?', ar: 'هل تستقبل MyZakat زكاة الفطر والكفارة؟' },
  fitrA: {
    en: 'Yes. Work out the amount with our zakat al-fitr or kaffarah calculator, then continue to the donate page: your gift is recorded as zakat al-fitr or kaffarah.',
    ar: 'نعم. احسب المبلغ بحاسبة زكاة الفطر أو حاسبة الكفارة، ثم انتقل منها إلى صفحة التبرع، فيُسجَّل تبرعك زكاةَ فطر أو كفارةً.',
  },

  // Sponsorship
  sponsorHowQ: { en: 'How does sponsorship work?', ar: 'كيف تعمل الكفالة؟' },
  sponsorHowA: {
    en: 'You choose a child or a family our team has verified, and give every month: the whole monthly need or a share of it. In your space you see every payment, every distribution made with the money, and news from our team.',
    ar: 'تختار طفلًا أو أسرة تحقّق فريقنا من وضعها، وتقدّم دعمك كل شهر، سواء غطّيت الاحتياج الشهري كاملًا أو جزءًا منه. وفي صفحتك الخاصة تجد كل دفعة، وكل عملية صرف تمت من المال، وأخبار فريقنا.',
  },
  sponsorVerifyQ: { en: 'How do you verify the children and families?', ar: 'كيف تتحققون من الأطفال والأسر؟' },
  sponsorVerifyA: {
    en: 'Every profile is checked against identity papers, death and birth certificates and proof of need before it is published.',
    ar: 'تتم مراجعة كل ملف بالاستناد إلى وثائق الهوية وشهادات الوفاة والميلاد وإثبات الحاجة قبل نشره.',
  },
  sponsorZakatQ: { en: 'Can my sponsorship count as zakat?', ar: 'هل يمكن احتساب الكفالة من الزكاة؟' },
  sponsorZakatA: {
    en: 'Sponsorships are recorded as sadaqah. If you would like yours to be given as zakat, contact us before you start so we direct it to beneficiaries who are eligible for zakat.',
    ar: 'تُسجَّل الكفالات صدقةً. إن رغبت في أن تكون كفالتك من الزكاة، فتواصل معنا قبل البدء لنوجّهها إلى مستحقي الزكاة.',
  },
  sponsorStopQ: { en: 'Can I stop sponsoring?', ar: 'هل يمكنني إيقاف الكفالة؟' },
  sponsorStopA: {
    en: 'Yes. There is no commitment period. Stop from your space in two clicks, and you are never charged again.',
    ar: 'نعم، لا توجد مدة التزام. يمكنك التوقف من صفحتك بنقرتين، ولن يُخصم منك أي مبلغ بعدها.',
  },
  sponsorContactQ: { en: 'Can I write to or meet the child?', ar: 'هل يمكنني مراسلة الطفل أو لقاؤه؟' },
  sponsorContactA: {
    en: 'Not at present. To protect the children and the families, all contact goes through our team, who send you news. You can reach us any time if there is something you would like to pass on.',
    ar: 'ليس حاليًا. حمايةً للأطفال والأسر، يمر كل تواصل عبر فريقنا الذي يوافيك بالأخبار. ويمكنك مراسلتنا في أي وقت إن أردت إيصال شيء.',
  },

  // Projects and transparency
  whoQ: { en: 'Who carries out the projects?', ar: 'من ينفّذ المشاريع؟' },
  whoA: {
    en: 'Our field teams and partner organisations buy and hand out the aid. Every partner is reviewed and signs an agreement before any money is sent.',
    ar: 'تشتري فرقنا الميدانية والجمعيات الشريكة المساعدات وتوزّعها، وكل شريك يخضع للمراجعة ويوقّع اتفاقية قبل إرسال أي مبلغ.',
  },
  chooseQ: { en: 'How do you choose the projects you fund?', ar: 'كيف تختارون المشاريع التي تموّلونها؟' },
  chooseA: {
    en: 'Partners apply through our proposal form. Our review team studies each one and may ask for changes. Approved projects get a written agreement setting the amount, the number of people helped and how the money may be spent. When the work is done, the team sends a report with receipts, invoices, photos and videos, which we check against the agreement.',
    ar: 'يتقدّم الشركاء بطلباتهم عبر نموذج المقترحات، فيدرس فريق المراجعة كل طلب وقد يطلب تعديلات. ويحصل المشروع المقبول على اتفاقية مكتوبة تحدد المبلغ وعدد المستفيدين وأوجه الصرف. وعند انتهاء العمل يرسل الفريق تقريرًا مرفقًا بالإيصالات والفواتير والصور ومقاطع الفيديو، فنطابقه مع الاتفاقية.',
  },
  seeQ: { en: 'How can I see where my donation went?', ar: 'كيف أعرف أين ذهب تبرعي؟' },
  seeA: {
    en: 'Field teams send photos and videos from the distributions. Our staff review them, then publish them on the project’s page. Completed projects and their photos are listed on our projects page.',
    ar: 'ترسل الفرق الميدانية صورًا ومقاطع فيديو من التوزيعات، فيراجعها فريقنا ثم ينشرها على صفحة المشروع. وتجد المشاريع المنجزة وصورها في صفحة مشاريعنا.',
  },
  chooseWhereQ: { en: 'Can I choose where my donation goes?', ar: 'هل يمكنني اختيار وجهة تبرعي؟' },
  chooseWhereA: {
    en: 'Yes. On the donate page you can pick a specific project. If you choose “Where the need is greatest”, our team sends your gift to the most urgent need.',
    ar: 'نعم. يمكنك في صفحة التبرع اختيار مشروع بعينه، وإذا اخترت «حيث تشتد الحاجة» وجّه فريقنا تبرعك إلى أشد الاحتياجات إلحاحًا.',
  },

  // Applying for help
  proposalQ: { en: 'Our organisation runs a project. How do we apply for funding?', ar: 'لدى جمعيتنا مشروع. كيف نطلب تمويله؟' },
  proposalA: {
    en: 'Fill in the project proposal form. We email you a reference number, and you can follow your application at any time from My proposals with a sign-in code we email you; no account is needed.',
    ar: 'املأ نموذج مقترح المشروع، فنرسل إليك رقمًا مرجعيًا بالبريد الإلكتروني، ويمكنك متابعة طلبك في أي وقت من صفحة «مقترحاتي» برمز دخول نرسله إلى بريدك، دون الحاجة إلى إنشاء حساب.',
  },
  afterQ: { en: 'What happens after we apply?', ar: 'ماذا يحدث بعد تقديم الطلب؟' },
  afterA: {
    en: 'We review your proposal and may ask for changes. If we approve it, we send an agreement, then the funds. When the work is done, you send a completion report with receipts and photos. You can apply again once that report is accepted.',
    ar: 'نراجع مقترحك وقد نطلب تعديلات. فإذا وافقنا عليه أرسلنا إليك الاتفاقية ثم التمويل. وعند انتهاء العمل ترسل تقرير إنجاز مرفقًا بالإيصالات والصور، ويمكنك التقدم بطلب جديد بعد قبول هذا التقرير.',
  },
  familyQ: { en: 'My family needs help. Can we request sponsorship?', ar: 'أسرتي محتاجة، فهل يمكننا طلب كفالة؟' },
  familyA: {
    en: 'Yes. Families, guardians and associations can request sponsorship for a family in need or an orphan. We review every request in confidence, and you can follow yours, with messages from our team, from Follow my request.',
    ar: 'نعم. يمكن للأسر والأوصياء والجمعيات طلب كفالة لأسرة محتاجة أو ليتيم، وندرس كل طلب بسرية تامة، ويمكنك متابعة طلبك ورسائل فريقنا من صفحة «متابعة طلبي».',
  },

  // Link labels
  lDonate: { en: 'Go to the donate page', ar: 'انتقل إلى صفحة التبرع' },
  lPolicy: { en: 'Read our donation policy', ar: 'اطّلع على سياسة التبرعات' },
  lAccount: { en: 'Create an account', ar: 'أنشئ حسابًا' },
  lCalc: { en: 'Open the zakat calculator', ar: 'افتح حاسبة الزكاة' },
  lNisab: { en: 'Today’s nisab', ar: 'النصاب اليوم' },
  lFitr: { en: 'Zakat al-fitr calculator', ar: 'حاسبة زكاة الفطر' },
  lSponsor: { en: 'How sponsorship works', ar: 'كيف تعمل الكفالة' },
  lHowWeWork: { en: 'How we work', ar: 'كيف نعمل' },
  lProjects: { en: 'See our projects', ar: 'شاهد مشاريعنا' },
  lProposal: { en: 'Submit a project proposal', ar: 'قدّم مقترح مشروع' },
  lRequest: { en: 'Request sponsorship', ar: 'اطلب كفالة' },
})

interface Item {
  q: Message
  a: Message
  link?: { to: string; label: Message }
}

interface Group {
  id: string
  title: Message
  items: Item[]
}

const GROUPS: Group[] = [
  {
    id: 'giving',
    title: M.gGiving,
    items: [
      { q: M.howGiveQ, a: M.howGiveA, link: { to: '/donate', label: M.lDonate } },
      { q: M.costQ, a: M.costA, link: { to: '/donation-policy', label: M.lPolicy } },
      { q: M.safeQ, a: M.safeA },
      { q: M.taxQ, a: M.taxA },
      { q: M.receiptQ, a: M.receiptA },
      { q: M.accountQ, a: M.accountA, link: { to: '/register', label: M.lAccount } },
      { q: M.cancelQ, a: M.cancelA },
      { q: M.refundQ, a: M.refundA, link: { to: '/donation-policy', label: M.lPolicy } },
    ],
  },
  {
    id: 'zakat',
    title: M.gZakat,
    items: [
      { q: M.whatZakatQ, a: M.whatZakatA },
      { q: M.calcQ, a: M.calcA, link: { to: '/zakat-calculator', label: M.lCalc } },
      { q: M.nisabQ, a: M.nisabA, link: { to: '/nisab', label: M.lNisab } },
      { q: M.diffQ, a: M.diffA },
      { q: M.markZakatQ, a: M.markZakatA, link: { to: '/donate', label: M.lDonate } },
      { q: M.fitrQ, a: M.fitrA, link: { to: '/zakat-al-fitr-calculator', label: M.lFitr } },
    ],
  },
  {
    id: 'sponsorship',
    title: M.gSponsor,
    items: [
      { q: M.sponsorHowQ, a: M.sponsorHowA, link: { to: '/sponsor', label: M.lSponsor } },
      { q: M.sponsorVerifyQ, a: M.sponsorVerifyA },
      { q: M.sponsorZakatQ, a: M.sponsorZakatA },
      { q: M.sponsorStopQ, a: M.sponsorStopA },
      { q: M.sponsorContactQ, a: M.sponsorContactA },
    ],
  },
  {
    id: 'projects',
    title: M.gProjects,
    items: [
      { q: M.whoQ, a: M.whoA },
      { q: M.chooseQ, a: M.chooseA, link: { to: '/how-we-work', label: M.lHowWeWork } },
      { q: M.seeQ, a: M.seeA, link: { to: '/completed-projects', label: M.lProjects } },
      { q: M.chooseWhereQ, a: M.chooseWhereA },
    ],
  },
  {
    id: 'applying',
    title: M.gApply,
    items: [
      { q: M.proposalQ, a: M.proposalA, link: { to: '/submit-proposal', label: M.lProposal } },
      { q: M.afterQ, a: M.afterA },
      { q: M.familyQ, a: M.familyA, link: { to: '/sponsor/apply', label: M.lRequest } },
    ],
  },
]

const VARS = { legalName: ORG.legalName, ein: ORG.ein, email: ORG.email }

const Faq = () => {
  const t = useT()
  const answer = (m: Message) => t(m, VARS)
  const jsonLd = getFaqJsonLd(
    GROUPS.flatMap((g) => g.items.map((item) => ({ question: t(item.q), answer: answer(item.a) }))),
  )

  return (
    <div className="min-h-screen bg-white">
      <SEOHead title={t(M.seoTitle)} description={t(M.seoDescription)} canonicalPath="/faq" jsonLd={jsonLd} />

      <PageHeader crumbs={[{ to: '/about', label: t(C.about) }]} title={t(M.title)} description={t(M.lead)} />

      <div className="section">
        <div className="section-container grid gap-10 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-16">
          {/* Topic links: a row of chips on phones, a sticky list beside the answers on wide screens. */}
          <nav aria-label={t(M.jumpTo)} className="lg:sticky lg:top-28 lg:self-start">
            <p className="eyebrow mb-3 hidden lg:block">{t(M.jumpTo)}</p>
            <ul className="flex flex-wrap gap-2 lg:flex-col lg:gap-1">
              {GROUPS.map((g) => (
                <li key={g.id}>
                  <a
                    href={`#${g.id}`}
                    className="inline-flex min-h-[44px] items-center rounded-full border border-sand-200 bg-sand-50 px-4 text-sm font-medium text-primary-800 hover:border-primary-300 hover:bg-primary-50 lg:w-full lg:rounded-lg lg:border-0 lg:bg-transparent lg:px-3"
                  >
                    {t(g.title)}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="max-w-3xl space-y-14">
            {GROUPS.map((g) => (
              <section key={g.id} id={g.id} aria-labelledby={`${g.id}-title`} className="scroll-mt-28">
                <h2 id={`${g.id}-title`} className="section-title">{t(g.title)}</h2>
                <div className="card mt-6 divide-y divide-gray-200 py-1">
                  {g.items.map((item) => (
                    <Disclosure key={item.q.en} variant="plain" title={t(item.q)}>
                      <p className="leading-relaxed">{answer(item.a)}</p>
                      {item.link && (
                        <Link to={item.link.to} className="link inline-flex items-center gap-1 text-sm">
                          {t(item.link.label)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
                        </Link>
                      )}
                    </Disclosure>
                  ))}
                </div>
              </section>
            ))}

            <div className="card-tinted flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="card-title">{t(M.notAnswered)}</h2>
                <p className="mt-1 text-gray-700">{t(M.notAnsweredBody)}</p>
              </div>
              <Link to="/contact" className="btn-secondary shrink-0">{t(M.contactUs)}</Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Faq
