/** Every project, proposals and fundraising, in the homepage's order (/completed-projects). */
import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import { ProjectItemGrid } from '../components/OurProjectsSection'
import { fetchProjects, type ProjectItem } from '../utils/fieldProjectsApi'
import { defineMessages, useT } from '../i18n'

const M = defineMessages({
  title: { en: 'Our projects', ar: 'مشاريعنا' },
  lead: {
    en: 'Every project, completed or under way, with photos and videos from our field teams where we have them.',
    ar: 'كل المشاريع، المكتملة منها والجارية، مع صور ومقاطع فيديو من فرقنا الميدانية حيثما توفّرت.',
  },
  empty: { en: 'Projects will appear here soon.', ar: 'ستظهر المشاريع هنا قريبًا.' },
  loading: { en: 'Loading', ar: 'جارٍ التحميل' },
})

const CompletedProjects = () => {
  const t = useT()
  const [items, setItems] = useState<ProjectItem[] | null>(null)

  useEffect(() => {
    fetchProjects().then((d) => setItems(d.items)).catch(() => setItems([]))
  }, [])

  return (
    <div className="min-h-screen bg-gray-50">
      <SEOHead title={t(M.title)} description={t(M.lead)} canonicalPath="/completed-projects" />
      <div className="section-container py-10 sm:py-14">
        <h1 className="text-3xl sm:text-4xl font-bold text-gray-900">{t(M.title)}</h1>
        <p className="text-gray-600 mt-2 mb-8 max-w-2xl">{t(M.lead)}</p>
        {items === null ? (
          <div className="py-16 flex justify-center" role="status">
            <Loader2 className="w-6 h-6 animate-spin text-primary-600" aria-hidden="true" />
            <span className="sr-only">{t(M.loading)}</span>
          </div>
        ) : items.length === 0 ? (
          <p className="text-gray-600">{t(M.empty)}</p>
        ) : (
          <ProjectItemGrid items={items} />
        )}
      </div>
    </div>
  )
}

export default CompletedProjects
