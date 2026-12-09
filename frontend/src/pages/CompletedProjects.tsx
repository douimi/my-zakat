/** Every completed field project with published photos or videos, newest first. */
import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import CompletedProjectCard from '../components/CompletedProjectCard'
import { fetchCompletedProjects, type CompletedProject } from '../utils/fieldProjectsApi'
import { defineMessages, useT } from '../i18n'

const M = defineMessages({
  title: { en: 'Completed projects', ar: 'مشاريع مكتملة' },
  lead: {
    en: 'Every project our field teams have completed, with their photos and videos.',
    ar: 'كل المشاريع التي أكملتها فرقنا الميدانية، مع صورها ومقاطع الفيديو الخاصة بها.',
  },
  empty: { en: 'Completed projects will appear here soon.', ar: 'ستظهر المشاريع المكتملة هنا قريبًا.' },
  loading: { en: 'Loading', ar: 'جارٍ التحميل' },
})

const CompletedProjects = () => {
  const t = useT()
  const [items, setItems] = useState<CompletedProject[] | null>(null)

  useEffect(() => {
    fetchCompletedProjects(200).then((d) => setItems(d.items)).catch(() => setItems([]))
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
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {items.map((p) => <CompletedProjectCard key={p.id} project={p} />)}
          </div>
        )}
      </div>
    </div>
  )
}

export default CompletedProjects
