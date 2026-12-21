/**
 * Who we are: a short, checkable introduction (registered nonprofit, how the
 * aid is delivered, how zakat is kept apart), the mission in one sentence, and
 * the promise donors ask about first, set over a real photo of the team in the
 * field. The "100%" is the owner's commitment, also written into the Donation
 * policy (§4), the FAQ and How we work — keep them in step. Inspired by the
 * "Welcome / Our mission" block of the client's first site.
 */
import { Link } from 'react-router-dom'
import { ArrowRight, BadgeCheck, Scale, Truck } from 'lucide-react'
import { defineMessages, useT } from '../../i18n'
import { ORG } from '../../utils/org'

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
  title: { en: 'A registered US foundation with one simple promise', ar: 'مؤسسة أمريكية مسجّلة، ووعد واحد بسيط' },
  intro: {
    en: 'MyZakat is the Zakat Distribution Foundation, based in Winchester, Virginia. It began as personal giving: a few people meeting urgent needs with their own money. It became a foundation so that others could give through it too, and it still works the same way.',
    ar: 'MyZakat هي مؤسسة توزيع الزكاة، ومقرّها وينشستر بولاية فيرجينيا. بدأت عطاءً شخصيًا: أفراد يسدّون احتياجات عاجلة من مالهم الخاص، ثم صارت مؤسسة ليتمكن غيرهم من العطاء من خلالها، وما زالت تعمل بالروح نفسها.',
  },
  registeredTitle: { en: 'Registered and accountable', ar: 'مسجّلة وخاضعة للمساءلة' },
  registeredBody: {
    en: 'A 501(c)(3) nonprofit, EIN {ein}. Every donation is receipted.',
    ar: 'مؤسسة غير ربحية وفق البند \u2066501(c)(3)\u2069، رقمها الضريبي \u2066{ein}\u2069. ولكل تبرع إيصال.',
  },
  groundTitle: { en: 'Close to the ground', ar: 'قريبة من الميدان' },
  groundBody: {
    en: 'Our field teams and partner associations deliver the aid themselves, one specific need at a time.',
    ar: 'تتولى فرقنا الميدانية والجمعيات الشريكة إيصال المساعدات بنفسها، حاجةً محددة في كل مرة.',
  },
  zakatTitle: { en: 'Zakat kept apart', ar: 'الزكاة في موضعها' },
  zakatBody: {
    en: 'Zakat goes only to the people entitled to it, as the Qur’an sets out (9:60).',
    ar: 'لا تُصرف الزكاة إلا لمستحقيها كما بيّنهم القرآن الكريم (التوبة: 60).',
  },
  missionLabel: { en: 'Our mission', ar: 'رسالتنا' },
  mission: {
    en: 'To deliver your zakat and sadaqah to the people entitled to it, and to show you where it went.',
    ar: 'أن نوصل زكاتك وصدقتك إلى مستحقيها، وأن نريك أين ذهبت.',
  },
  readStory: { en: 'Read our story', ar: 'اقرأ قصتنا' },
  howWeWork: { en: 'How we work', ar: 'كيف نعمل' },
})

interface WhoWeAreProps {
  className?: string
  /** A real photo of the team at work (the homepage passes a gallery photo). */
  photoUrl?: string | null
}

const WhoWeAre = ({ className = 'section-alt', photoUrl }: WhoWeAreProps) => {
  const t = useT()
  const points = [
    { Icon: BadgeCheck, title: M.registeredTitle, body: t(M.registeredBody, { ein: ORG.ein.replace('-', '\u2011') /* non-breaking hyphen: never split the EIN */ }) },
    { Icon: Truck, title: M.groundTitle, body: t(M.groundBody) },
    { Icon: Scale, title: M.zakatTitle, body: t(M.zakatBody) },
  ]

  const promise = (
    <div className="rounded-3xl bg-primary-900 p-7 text-white shadow-xl sm:p-8">
      <p className="ltr-nums font-heading text-6xl font-semibold leading-none text-accent-400 sm:text-7xl">{t(PROMISE.figure)}</p>
      <p className="mt-3 font-heading text-2xl font-semibold leading-snug text-white">{t(PROMISE.line)}</p>
      <p className="mt-3 leading-relaxed text-primary-100">{t(PROMISE.detail)}</p>
    </div>
  )

  return (
    <section aria-labelledby="home-who-title" className={className}>
      <div className="section-container grid items-center gap-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-16">
        <div>
          <p className="eyebrow">{t(M.eyebrow)}</p>
          <h2 id="home-who-title" className="section-title mt-2">{t(M.title)}</h2>
          <p className="mt-5 text-lg leading-relaxed text-gray-700">{t(M.intro)}</p>

          <ul className="mt-8 grid gap-5 sm:grid-cols-3">
            {points.map(({ Icon, title, body }) => (
              <li key={title.en}>
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-accent-700 shadow-sm ring-1 ring-sand-200">
                  <Icon aria-hidden="true" className="h-5 w-5" />
                </span>
                <h3 className="mt-3 font-heading text-lg font-semibold text-primary-950">{t(title)}</h3>
                <p className="mt-1 text-sm leading-relaxed text-gray-600">{body}</p>
              </li>
            ))}
          </ul>

          <div className="mt-8 border-s-4 border-accent-500 ps-5">
            <p className="text-sm font-semibold text-accent-800">{t(M.missionLabel)}</p>
            <p className="mt-1 font-heading text-xl font-semibold text-primary-950">{t(M.mission)}</p>
          </div>

          <div className="mt-7 flex flex-wrap gap-x-6 gap-y-3">
            <Link to="/about" className="link inline-flex items-center gap-1">
              {t(M.readStory)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
            <Link to="/how-we-work" className="link inline-flex items-center gap-1">
              {t(M.howWeWork)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {/* The team in the field, with the promise over its foot; the promise alone without a photo. */}
        {photoUrl ? (
          <div className="relative pb-24 sm:pb-16">
            <div className="overflow-hidden rounded-3xl bg-sand-200">
              <img src={photoUrl} alt="" loading="lazy" className="aspect-[4/5] w-full object-cover sm:aspect-[5/4] lg:aspect-[4/5]" />
            </div>
            <div className="absolute inset-x-4 bottom-0 sm:inset-x-auto sm:start-6 sm:end-24 lg:-start-8 lg:end-12">{promise}</div>
          </div>
        ) : (
          promise
        )}
      </div>
    </section>
  )
}

export default WhoWeAre
