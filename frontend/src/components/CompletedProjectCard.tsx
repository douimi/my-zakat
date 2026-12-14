/**
 * A project proposal carried out by a field team: its cover photo, where, for
 * how many people, and a Completed or In progress tag. When it has published
 * photos or videos the whole card opens its page, where they are; otherwise
 * it is a plain card.
 */
import { Link } from 'react-router-dom'
import { Camera, CheckCircle2, Film, Hourglass, MapPin, Users } from 'lucide-react'
import { getStaticFileUrl } from '../utils/api'
import { hasMedia, type ProjectItem } from '../utils/fieldProjectsApi'
import { defineMessages, useFormat, useT } from '../i18n'

export const COMPLETED_MESSAGES = defineMessages({
  completedOn: { en: 'Completed {date}', ar: 'اكتمل في {date}' },
  completed: { en: 'Completed', ar: 'مكتمل' },
  inProgress: { en: 'In progress', ar: 'قيد التنفيذ' },
  beneficiaries: { en: '{count} {label}', ar: '{count} {label}' },
  photos: { en: '{count} photos', ar: '{count} صورة' },
  videos: { en: '{count} videos', ar: '{count} فيديو' },
  seePhotos: { en: 'See the photos and videos', ar: 'شاهد الصور والفيديوهات' },
})
const M = COMPLETED_MESSAGES

/** Photo and video counts over a card's image. */
export const MediaCounts = ({ photos, videos }: { photos: number; videos: number }) => (
  <span className="absolute bottom-3 end-3 inline-flex items-center gap-2 rounded-full bg-black/60 text-white text-xs px-2.5 py-1">
    {photos > 0 && <span className="inline-flex items-center gap-1"><Camera className="w-3.5 h-3.5" aria-hidden="true" />{photos}</span>}
    {videos > 0 && <span className="inline-flex items-center gap-1"><Film className="w-3.5 h-3.5" aria-hidden="true" />{videos}</span>}
  </span>
)

/** The Completed / In progress tag. */
export const ProgressTag = ({ completed }: { completed: boolean }) => {
  const t = useT()
  return completed ? (
    <span className="badge-success shadow-sm inline-flex items-center gap-1">
      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> {t(M.completed)}
    </span>
  ) : (
    <span className="badge-primary shadow-sm inline-flex items-center gap-1">
      <Hourglass className="w-3.5 h-3.5" aria-hidden="true" /> {t(M.inProgress)}
    </span>
  )
}

const CompletedProjectCard = ({ project }: { project: ProjectItem }) => {
  const t = useT()
  const { date } = useFormat()
  const withMedia = hasMedia(project)

  const body = (
    <>
      <div className="relative h-48 sm:h-56 overflow-hidden bg-gray-100">
        {project.cover_url ? (
          <img src={getStaticFileUrl(`${project.cover_url}?w=800`)} alt="" loading="lazy"
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" />
        ) : (
          <div className="w-full h-full flex items-center justify-center"><Camera className="w-12 h-12 text-gray-300" aria-hidden="true" /></div>
        )}
        <span className="absolute top-3 start-3"><ProgressTag completed={project.completed} /></span>
        {withMedia && <MediaCounts photos={project.photos} videos={project.videos} />}
      </div>
      <div className="card-body">
        <h3 className={`card-title mb-2 line-clamp-2 ${withMedia ? 'group-hover:text-primary-700' : ''}`}>{project.title}</h3>
        <ul className="space-y-1 text-sm text-gray-600">
          {project.location && (
            <li className="inline-flex items-center gap-1.5"><MapPin className="w-4 h-4 text-gray-400" aria-hidden="true" />{project.location}</li>
          )}
          {project.beneficiaries ? (
            <li className="flex items-center gap-1.5"><Users className="w-4 h-4 text-gray-400" aria-hidden="true" />
              {t(M.beneficiaries, { count: project.beneficiaries, label: project.beneficiaries_label || '' })}</li>
          ) : null}
          {project.completed_at && <li className="text-xs text-gray-500">{t(M.completedOn, { date: date(project.completed_at, 'long') })}</li>}
        </ul>
        {withMedia && <p className="mt-4 text-sm font-semibold text-primary-700">{t(M.seePhotos)} →</p>}
      </div>
    </>
  )

  if (!withMedia) return <div className="card-media">{body}</div>
  return (
    <Link to={project.page}
      className="card-media group block focus:outline-none focus-visible:ring-4 focus-visible:ring-primary-300 rounded-xl"
      aria-label={`${project.title} — ${t(M.seePhotos)}`}>
      {body}
    </Link>
  )
}

export default CompletedProjectCard
