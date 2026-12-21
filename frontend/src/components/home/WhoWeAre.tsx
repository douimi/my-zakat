/**
 * Who we are, and the promise donors ask about first: none of their money pays
 * for our running costs. The story is the one on the About page (personal
 * giving that became a foundation); the "100%" is the owner's commitment,
 * also written into the Donation policy (§4) and the FAQ — keep the three in
 * step. Inspired by the "Welcome / Our mission" block of the client's first site.
 */
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { defineMessages, useT } from '../../i18n'

export const PROMISE = defineMessages({
  figure: { en: '100%', ar: '100%' },
  line: { en: 'of your donation goes to people in need.', ar: 'من تبرعك يذهب إلى المحتاجين.' },
  detail: {
    en: 'We keep nothing from your gift for salaries, rent or any other running cost.',
    ar: 'لا نقتطع من تبرعك شيئًا للرواتب أو الإيجار أو أي مصاريف تشغيلية أخرى.',
  },
})

const M = defineMessages({
  eyebrow: { en: 'Who we are', ar: 'من نحن' },
  title: { en: 'Our story and our mission', ar: 'قصتنا ورسالتنا' },
  story: {
    en: 'MyZakat began as personal giving: a few people meeting urgent needs with their own money. It grew into the Zakat Distribution Foundation, a 501(c)(3) nonprofit based in Winchester, Virginia, so that others could give through it too. It still works the same way, one specific need at a time, with people on the ground.',
    ar: 'بدأت MyZakat عطاءً شخصيًا: أفراد يسدّون احتياجات عاجلة من مالهم الخاص. ثم صارت مؤسسة توزيع الزكاة، وهي مؤسسة غير ربحية مسجّلة وفق البند ⁦501(c)(3)⁩ ومقرّها وينشستر بولاية فيرجينيا، ليتمكن غيرهم من العطاء من خلالها. وما زالت تعمل بالطريقة نفسها: حاجةً محددة في كل مرة، مع فرق على الأرض.',
  },
  missionLabel: { en: 'Our mission', ar: 'رسالتنا' },
  mission: {
    en: 'To deliver your zakat and sadaqah to the people entitled to it, and to show you where it went.',
    ar: 'أن نوصل زكاتك وصدقتك إلى مستحقيها، وأن نريك أين ذهبت.',
  },
  readStory: { en: 'Read our story', ar: 'اقرأ قصتنا' },
  howWeWork: { en: 'How we work', ar: 'كيف نعمل' },
})

const WhoWeAre = ({ className = 'section-alt' }: { className?: string }) => {
  const t = useT()
  return (
    <section aria-labelledby="home-who-title" className={className}>
      <div className="section-container grid items-center gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-16">
        <div>
          <p className="eyebrow">{t(M.eyebrow)}</p>
          <h2 id="home-who-title" className="section-title mt-2">{t(M.title)}</h2>
          <p className="mt-5 text-lg leading-relaxed text-gray-700">{t(M.story)}</p>
          <div className="mt-6 border-s-4 border-accent-500 ps-5">
            <p className="text-sm font-semibold text-accent-800">{t(M.missionLabel)}</p>
            <p className="mt-1 font-heading text-xl font-semibold text-primary-950">{t(M.mission)}</p>
          </div>
          <div className="mt-8 flex flex-wrap gap-x-6 gap-y-3">
            <Link to="/about" className="link inline-flex items-center gap-1">
              {t(M.readStory)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
            <Link to="/how-we-work" className="link inline-flex items-center gap-1">
              {t(M.howWeWork)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {/* The promise, set large: the one fact a donor should leave with. */}
        <div className="rounded-3xl bg-primary-900 p-8 text-white sm:p-10">
          <p className="ltr-nums font-heading text-7xl font-semibold leading-none text-accent-400 sm:text-8xl">
            {t(PROMISE.figure)}
          </p>
          <p className="mt-4 font-heading text-2xl font-semibold leading-snug text-white sm:text-3xl">{t(PROMISE.line)}</p>
          <p className="mt-4 text-lg leading-relaxed text-primary-100">{t(PROMISE.detail)}</p>
        </div>
      </div>
    </section>
  )
}

export default WhoWeAre
