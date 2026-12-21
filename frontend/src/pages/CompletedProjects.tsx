/**
 * /completed-projects: "You see the result", the third step of the gift's
 * journey. Every project, proposals and fundraising, completed ones first, each
 * card leading with a photo from the field and opening the project's page
 * where the team's photos and videos are. Projects still under way follow.
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import { JOURNEY } from '../components/trust/GiftJourney'
import { ProjectGridSkeleton, ProjectItemGrid } from '../components/OurProjectsSection'
import { fetchProjects, hasMedia, type ProjectItem } from '../utils/fieldProjectsApi'
import { getStaticFileUrl } from '../utils/api'
import { defineMessages, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  seoTitle: { en: 'Completed projects, with photos from the field', ar: 'المشاريع المنجزة بالصور من الميدان' },
  lead: {
    en: 'Our field teams send photos and videos from every distribution. We publish them on each project’s page, so you can see where the money went.',
    ar: 'ترسل فرقنا الميدانية صورًا ومقاطع فيديو من كل توزيع، وننشرها على صفحة كل مشروع لترى بعينك أين ذهبت التبرعات.',
  },
  imageAlt: { en: 'A photo sent by one of our field teams', ar: 'صورة أرسلها أحد فرقنا الميدانية' },
  completed: { en: 'Completed', ar: 'مشاريع أُنجزت' },
  completedLead: {
    en: 'Delivered and reported on by the team that carried them out.',
    ar: 'نُفّذت، وقدّم الفريق المنفّذ تقريره عنها.',
  },
  underWay: { en: 'Under way', ar: 'مشاريع قيد التنفيذ' },
  underWayLead: {
    en: 'Funded or being delivered now. Photos are added as the teams send them.',
    ar: 'مُوّلت أو يجري تنفيذها الآن، وتُضاف الصور فور وصولها من الفرق.',
  },
  empty: { en: 'Projects will appear here soon.', ar: 'ستظهر المشاريع هنا قريبًا.' },
  loading: { en: 'Loading projects', ar: 'جارٍ تحميل المشاريع' },
  openNow: { en: 'See projects open for donations', ar: 'مشاريع مفتوحة للتبرع' },
})

const CompletedProjects = () => {
  const t = useT()
  const [items, setItems] = useState<ProjectItem[] | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchProjects()
      .then((d) => { if (!cancelled) setItems(Array.isArray(d.items) ? d.items : []) })
      .catch(() => { if (!cancelled) setItems([]) })
    return () => { cancelled = true }
  }, [])

  // Within each group, projects with photos lead (the server already orders them that way).
  const byMedia = (a: ProjectItem, b: ProjectItem) => Number(hasMedia(b)) - Number(hasMedia(a))
  const done = (items || []).filter((i) => i.completed).sort(byMedia)
  const underWay = (items || []).filter((i) => !i.completed).sort(byMedia)
  const cover = (items || []).find((i) => i.cover_url)?.cover_url

  return (
    <>
      <SEOHead title={t(M.seoTitle)} description={t(M.lead)} canonicalPath="/completed-projects" />
      <PageHeader
        eyebrow={t(JOURNEY.step3Title)}
        title={t(C.completedProjects)}
        description={t(M.lead)}
        image={cover ? { src: getStaticFileUrl(`${cover}?w=1200`), alt: t(M.imageAlt) } : null}
        actions={<Link to="/projects" className="btn-secondary">{t(M.openNow)}</Link>}
      />

      {items === null ? (
        <section className="section"><div className="section-container"><ProjectGridSkeleton label={t(M.loading)} /></div></section>
      ) : items.length === 0 ? (
        <section className="section"><div className="section-container"><p className="text-gray-700">{t(M.empty)}</p></div></section>
      ) : (
        <>
          {done.length > 0 && (
            <section className="section" aria-labelledby="done-title">
              <div className="section-container">
                <div className="mb-8">
                  <h2 id="done-title" className="section-title">{t(M.completed)}</h2>
                  <p className="section-lead">{t(M.completedLead)}</p>
                </div>
                <ProjectItemGrid items={done} />
              </div>
            </section>
          )}
          {underWay.length > 0 && (
            <section className={done.length > 0 ? 'section-alt' : 'section'} aria-labelledby="underway-title">
              <div className="section-container">
                <div className="mb-8">
                  <h2 id="underway-title" className="section-title">{t(M.underWay)}</h2>
                  <p className="section-lead">{t(M.underWayLead)}</p>
                </div>
                <ProjectItemGrid items={underWay} />
              </div>
            </section>
          )}
        </>
      )}
    </>
  )
}

export default CompletedProjects
