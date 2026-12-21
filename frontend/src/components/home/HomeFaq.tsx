/**
 * The homepage questions, shown collapsed and also published as FAQPage
 * JSON-LD (Home passes `useHomeFaqs()` to SEOHead), so what search engines
 * read is exactly what the visitor can open.
 */
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import Disclosure from '../ui/Disclosure'
import { defineMessages, useT } from '../../i18n'
import { ORG } from '../../utils/org'

const M = defineMessages({
  title: { en: 'Common questions', ar: 'أسئلة شائعة' },
  lead: {
    en: 'Short answers to what donors ask us most. More on the questions and answers page.',
    ar: 'إجابات موجزة عمّا يسألنا عنه المتبرعون كثيرًا، وتجد المزيد في صفحة الأسئلة والأجوبة.',
  },
  allQuestions: { en: 'All questions and answers', ar: 'جميع الأسئلة والأجوبة' },

  whatIsZakatQ: { en: 'What is zakat?', ar: 'ما الزكاة؟' },
  whatIsZakatA: {
    en: 'Zakat is one of the five pillars of Islam: a yearly payment of 2.5% of the wealth a Muslim has held above the nisab for a full lunar year. It goes to the people the Qur’an names as entitled to it, among them the poor and the needy.',
    ar: 'الزكاة ركن من أركان الإسلام الخمسة، وهي حقّ سنوي مقداره ربع العشر (2.5%) من المال الذي بلغ النصاب وحال عليه الحول، تُدفع إلى الأصناف التي سمّاها القرآن الكريم، ومنهم الفقراء والمساكين.',
  },
  calculateQ: { en: 'How do I calculate my zakat?', ar: 'كيف أحسب زكاتي؟' },
  calculateA: {
    en: 'Enter your cash, gold, silver, investments and business assets in our zakat calculator, along with any debts due now. If what remains is at or above the nisab, your zakat is 2.5% of it.',
    ar: 'أدخل في حاسبة الزكاة ما تملكه من نقود وذهب وفضة واستثمارات وأصول تجارية، وما عليك من ديون حالّة. فإن بلغ الباقي النصاب أو زاد عليه، فزكاتك ربع العشر (2.5%) منه.',
  },
  costQ: { en: 'Does MyZakat keep part of my donation for its running costs?', ar: 'هل تقتطع MyZakat جزءًا من تبرعي لمصاريفها التشغيلية؟' },
  costA: {
    en: 'No. 100% of your donation goes to people in need. We keep nothing from your gift for salaries, rent or any other running cost.',
    ar: 'لا. يذهب 100% من تبرعك إلى المحتاجين، ولا نقتطع منه شيئًا للرواتب أو الإيجار أو أي مصاريف تشغيلية أخرى.',
  },
  taxQ: { en: 'Is my donation tax-deductible?', ar: 'هل يُخصم تبرعي من الضرائب؟' },
  taxA: {
    en: 'Yes, as allowed by US law. {legalName} is a 501(c)(3) nonprofit (EIN {ein}), and you receive a tax receipt by email for every donation.',
    ar: 'نعم، في حدود ما يسمح به القانون الأمريكي. فمؤسسة توزيع الزكاة ({legalName}) جمعية غير ربحية مسجّلة وفق البند \u2066501(c)(3)\u2069 ورقمها الضريبي \u2066{ein}\u2069، ويصلك إيصال ضريبي بالبريد الإلكتروني عن كل تبرع.',
  },
  differenceQ: { en: 'What is the difference between zakat and sadaqah?', ar: 'ما الفرق بين الزكاة والصدقة؟' },
  differenceA: {
    en: 'Zakat is an obligation, with set rules on who pays it, how much, and who may receive it. Sadaqah is voluntary: any amount, at any time, for any good cause.',
    ar: 'الزكاة فريضة لها أحكام محددة فيمن تجب عليه ومقدارها ومستحقيها، أما الصدقة فتطوّع: بأي مبلغ، وفي أي وقت، ولأي وجه من وجوه الخير.',
  },
})

/** The four questions, in the reader's language. */
export const useHomeFaqs = () => {
  const t = useT()
  return [
    { question: t(M.costQ), answer: t(M.costA) },
    { question: t(M.whatIsZakatQ), answer: t(M.whatIsZakatA) },
    { question: t(M.calculateQ), answer: t(M.calculateA) },
    { question: t(M.taxQ), answer: t(M.taxA, { legalName: ORG.legalName, ein: ORG.ein }) },
    { question: t(M.differenceQ), answer: t(M.differenceA) },
  ]
}

const HomeFaq = ({ className = 'section-alt' }: { className?: string }) => {
  const t = useT()
  const faqs = useHomeFaqs()

  return (
    <section aria-labelledby="home-faq-title" className={className}>
      <div className="section-container grid gap-8 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
        <div>
          <h2 id="home-faq-title" className="section-title">{t(M.title)}</h2>
          <p className="section-lead">{t(M.lead)}</p>
          <p className="mt-6">
            <Link to="/faq" className="link inline-flex items-center gap-1">
              {t(M.allQuestions)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </p>
        </div>
        <div className="space-y-3">
          {faqs.map(({ question, answer }) => (
            <Disclosure key={question} title={question}>
              <p className="leading-relaxed">{answer}</p>
            </Disclosure>
          ))}
        </div>
      </div>
    </section>
  )
}

export default HomeFaq
