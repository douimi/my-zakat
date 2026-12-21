/**
 * /projects: every fundraising project, grouped by state so donors always know
 * what they are looking at: open for donations (a lone appeal shown wide),
 * upcoming, fully funded, then closed. Cards are the shared ProjectCard; the
 * field photo counts come from /api/field-projects so a project with photos
 * opens its page here too.
 */
import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import {
  ProjectCard,
  isProjectOpen, isProjectUpcoming, byOpeningDate,
  type Project, type ProjectMedia,
} from '../components/FundraisingProjectsSection'
import { isLikelyPhoto } from '../components/CompletedProjectCard'
import { ProjectGridSkeleton } from '../components/OurProjectsSection'
import { fetchProjects } from '../utils/fieldProjectsApi'
import { defineMessages, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  seoTitle: { en: 'Fund a project', ar: 'موّل مشروعًا' },
  seoDescription: {
    en: 'Every MyZakat fundraising project: its goal, what has been raised, what is still needed, and photos from the field once it is delivered.',
    ar: 'جميع مشاريع MyZakat لجمع التبرعات: هدف كل مشروع، وما جُمع له، وما يزال مطلوبًا، وصور الميدان بعد التنفيذ.',
  },
  eyebrow: { en: 'Projects', ar: 'المشاريع' },
  title: { en: 'Fund a project', ar: 'موّل مشروعًا' },
  lead: {
    en: 'Choose a specific project and follow it to the end: what it costs, what has been raised, and the photos our field team sends once it is delivered.',
    ar: 'اختر مشروعًا بعينه وتابعه حتى نهايته: كم يكلّف، وكم جُمع له، والصور التي يرسلها فريقنا الميداني بعد تنفيذه.',
  },
  imageAlt: { en: 'Aid being handed out on one of our projects', ar: 'توزيع المساعدات في أحد مشاريعنا' },
  loading: { en: 'Loading projects', ar: 'جارٍ تحميل المشاريع' },
  openNow: { en: 'Open for donations', ar: 'مفتوحة للتبرع' },
  openLead: { en: 'These projects still need your help to reach their goal.', ar: 'مشاريع ما تزال تحتاج إلى دعمك لتبلغ هدفها.' },
  noneOpen: {
    en: 'No project is open right now. You can still {link}.',
    ar: 'لا يوجد مشروع مفتوح للتبرع حاليًا، ويمكنك مع ذلك {link}.',
  },
  giveWhereNeeded: { en: 'give where the need is greatest', ar: 'التبرّع حيث تشتد الحاجة' },
  funded: { en: 'Fully funded', ar: 'مشاريع اكتمل تمويلها' },
  fundedLead: {
    en: 'Thanks to our donors, these reached their goal. Their photos go up as the teams send them.',
    ar: 'بلغت هذه المشاريع هدفها بفضل الله ثم بفضل المتبرعين، وتُنشر صورها فور وصولها من الفرق.',
  },
  seeDelivered: { en: 'See completed projects', ar: 'المشاريع المنجزة' },
  upcoming: { en: 'Coming soon', ar: 'مشاريع قادمة' },
  upcomingLead: { en: 'Announced, and opening for donations soon.', ar: 'أُعلن عنها، وسيُفتح باب التبرع لها قريبًا.' },
  past: { en: 'Closed projects', ar: 'مشاريع مغلقة' },
  pastLead: { en: 'No longer taking donations.', ar: 'لم تعد تستقبل التبرعات.' },
})

/** Put React nodes into the `{slot}`s of a translated sentence (word order differs per language). */
const fill = (text: string, slots: Record<string, ReactNode>) =>
  text.split(/\{(\w+)\}/).map((part, i) => (i % 2 ? <Fragment key={i}>{slots[part]}</Fragment> : part))

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

const ProjectGrid = ({ projects, media }: { projects: Project[]; media: Record<number, ProjectMedia> }) => (
  <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
    {projects.map((p) => <ProjectCard key={p.id} project={p} media={media[p.id]} />)}
  </div>
)

const Heading = ({ id, title, lead, aside }: { id: string; title: string; lead?: string; aside?: ReactNode }) => (
  <div className="section-head">
    <div>
      <h2 id={id} className="section-title">{title}</h2>
      {lead && <p className="section-lead">{lead}</p>}
    </div>
    {aside}
  </div>
)

const AllProjects = () => {
  const [projects, setProjects] = useState<Project[]>([])
  const [media, setMedia] = useState<Record<number, ProjectMedia>>({})
  const [loading, setLoading] = useState(true)
  const t = useT()

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        // include_inactive brings in archived projects so donors can browse the
        // foundation's full track record, not just what is active right now.
        const resp = await fetch(`${API_URL}/api/fundraising-projects/?include_inactive=true`)
        if (!resp.ok) return
        const data = await resp.json()
        if (!cancelled) setProjects(Array.isArray(data) ? data : [])
      } catch { /* silent: the page still renders its empty state */ }
      finally { if (!cancelled) setLoading(false) }
    })()
    // Photo counts and project pages, for the projects that have field media.
    fetchProjects()
      .then((d) => {
        if (cancelled || !Array.isArray(d.items)) return
        const byId: Record<number, ProjectMedia> = {}
        d.items.forEach((i) => { if (i.kind === 'fundraising') byId[i.id] = i })
        setMedia(byId)
      })
      .catch(() => { /* cards simply do not link */ })
    return () => { cancelled = true }
  }, [])

  // Featured projects lead within each group.
  const byFeatured = (a: Project, b: Project) => Number(b.is_featured) - Number(a.is_featured)
  const open = projects.filter(isProjectOpen).sort(byFeatured)
  const upcoming = projects.filter(isProjectUpcoming).sort(byOpeningDate)
  const funded = projects.filter((p) => p.is_active && !isProjectOpen(p) && !isProjectUpcoming(p)).sort(byFeatured)
  const past = projects.filter((p) => !p.is_active)
  // A photograph for the header: a funded project's (appeal images are often posters).
  const headerImage = [...funded, ...past, ...open].map((p) => p.image_url).find(isLikelyPhoto)

  return (
    <>
      <SEOHead title={t(M.seoTitle)} description={t(M.seoDescription)} canonicalPath="/projects" />

      <PageHeader
        eyebrow={t(M.eyebrow)}
        title={t(M.title)}
        crumbLabel={t(C.projects)}
        description={t(M.lead)}
        image={headerImage ? { src: headerImage, alt: t(M.imageAlt) } : null}
      />

      {loading ? (
        <section className="section"><div className="section-container"><ProjectGridSkeleton label={t(M.loading)} /></div></section>
      ) : (
        <>
          <section className="section" aria-labelledby="open-title">
            <div className="section-container">
              <Heading id="open-title" title={t(M.openNow)} lead={open.length > 0 ? t(M.openLead) : undefined} />
              {open.length === 1 ? (
                <ProjectCard project={open[0]} media={media[open[0].id]} layout="wide" />
              ) : open.length > 1 ? (
                <ProjectGrid projects={open} media={media} />
              ) : (
                <p className="text-lg text-gray-700">
                  {fill(t(M.noneOpen), { link: <Link to="/donate" className="link">{t(M.giveWhereNeeded)}</Link> })}
                </p>
              )}
            </div>
          </section>

          {upcoming.length > 0 && (
            <section className="section-alt" aria-labelledby="upcoming-title">
              <div className="section-container">
                <Heading id="upcoming-title" title={t(M.upcoming)} lead={t(M.upcomingLead)} />
                <ProjectGrid projects={upcoming} media={media} />
              </div>
            </section>
          )}

          {funded.length > 0 && (
            <section className={upcoming.length > 0 ? 'section' : 'section-alt'} aria-labelledby="funded-title">
              <div className="section-container">
                <Heading id="funded-title" title={t(M.funded)} lead={t(M.fundedLead)}
                  aside={(
                    <Link to="/completed-projects" className="link inline-flex shrink-0 items-center gap-1.5">
                      {t(M.seeDelivered)} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  )} />
                <ProjectGrid projects={funded} media={media} />
              </div>
            </section>
          )}

          {past.length > 0 && (
            <section className={(upcoming.length > 0) === (funded.length > 0) ? 'section-alt' : 'section'} aria-labelledby="past-title">
              <div className="section-container">
                <Heading id="past-title" title={t(M.past)} lead={t(M.pastLead)} />
                <ProjectGrid projects={past} media={media} />
              </div>
            </section>
          )}
        </>
      )}
    </>
  )
}

export default AllProjects
