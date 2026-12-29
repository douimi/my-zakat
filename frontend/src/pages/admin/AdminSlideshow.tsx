import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import { useForm } from 'react-hook-form'
import { Image as ImageIcon, Edit, Trash2, Save, Plus, ArrowUp, ArrowDown, Eye, EyeOff, CalendarClock, Languages } from 'lucide-react'
import { PageHeader, LoadingBlock, EmptyState, StatusBadge, Modal } from '../../components/admin'
import { slideshowAPI } from '../../utils/api'
import { useToast } from '../../contexts/ToastContext'
import { useConfirmation } from '../../hooks/useConfirmation'
import MediaInput from '../../components/MediaInput'

interface SlideshowSlide {
  id: number
  title: string
  description?: string
  image_filename?: string
  image_url?: string
  cta_text?: string
  cta_url?: string
  title_ar?: string | null
  description_ar?: string | null
  cta_text_ar?: string | null
  /** UTC, without offset (the API's plain TIMESTAMP). */
  starts_at?: string | null
  ends_at?: string | null
  display_order: number
  is_active: boolean
}

interface SlideForm {
  title: string
  description: string
  image_url: string
  cta_text: string
  cta_url: string
  title_ar: string
  description_ar: string
  cta_text_ar: string
  /** YYYY-MM-DD in the admin's own time zone; '' for no limit. */
  starts_on: string
  ends_on: string
  display_order: number
  is_active: boolean
}

const DAY_MS = 24 * 60 * 60 * 1000
const pad = (n: number) => String(n).padStart(2, '0')
const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
/** The API's UTC timestamp as a Date (it carries no offset). */
const fromApi = (value?: string | null) => (value ? new Date(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`) : null)

/** A start date shows the slide from that day's midnight, local time. */
const startToApi = (day: string) => (day ? new Date(`${day}T00:00:00`).toISOString() : null)
/** An end date keeps it up through that whole day: it comes down at the next midnight. */
const endToApi = (day: string) => (day ? new Date(new Date(`${day}T00:00:00`).getTime() + DAY_MS).toISOString() : null)
const startFromApi = (value?: string | null) => { const d = fromApi(value); return d ? localDay(d) : '' }
const endFromApi = (value?: string | null) => { const d = fromApi(value); return d ? localDay(new Date(d.getTime() - DAY_MS)) : '' }

/** The fields both create and update send. Empty optional texts and dates are sent as null, so they can be cleared. */
const toPayload = (data: SlideForm) => ({
  title: data.title,
  description: data.description || undefined,
  image_url: data.image_url || undefined,
  cta_text: data.cta_text || undefined,
  cta_url: data.cta_url || undefined,
  title_ar: (data.title_ar || '').trim() || null,
  description_ar: (data.description_ar || '').trim() || null,
  cta_text_ar: (data.cta_text_ar || '').trim() || null,
  starts_at: startToApi(data.starts_on),
  ends_at: endToApi(data.ends_on),
  display_order: data.display_order,
  is_active: data.is_active,
})

/** Whether the homepage shows the slide today, by its dates. */
const scheduleOf = (slide: SlideshowSlide, now = new Date()) => {
  const starts = fromApi(slide.starts_at)
  const ends = fromApi(slide.ends_at)
  if (starts && starts > now) return { state: 'scheduled' as const, text: `Starts ${starts.toLocaleDateString()}` }
  if (ends && ends <= now) return { state: 'ended' as const, text: `Ended ${new Date(ends.getTime() - DAY_MS).toLocaleDateString()}` }
  if (ends) return { state: 'running' as const, text: `Until ${new Date(ends.getTime() - DAY_MS).toLocaleDateString()}` }
  return null
}

const AdminSlideshow = () => {
  const [editingId, setEditingId] = useState<number | null>(null)
  // The form lives in a dialog, so the list gets the full width.
  const [showForm, setShowForm] = useState(false)
  const queryClient = useQueryClient()
  const { showSuccess, showError } = useToast()
  
  const { data: slides, isLoading } = useQuery('admin-slideshow', () => slideshowAPI.getAll(false))
  
  const { register, handleSubmit, reset, setValue, watch } = useForm<SlideForm>()
  
  const createMutation = useMutation(
    (data: SlideForm) => slideshowAPI.create(toPayload(data)),
    {
      onSuccess: () => {
        queryClient.invalidateQueries('admin-slideshow')
        reset()
        setShowForm(false)
        showSuccess('Success', 'Slide created successfully')
      },
      onError: (err: { response?: { data?: { detail?: string } } }) => {
        showError('Error', typeof err?.response?.data?.detail === 'string' ? err.response.data.detail : 'Failed to create slide')
      }
    }
  )

  const updateMutation = useMutation(
    ({ id, data }: { id: number; data: SlideForm }) => slideshowAPI.update(id, toPayload(data)),
    {
      onSuccess: () => {
        queryClient.invalidateQueries('admin-slideshow')
        setEditingId(null)
        reset()
        setShowForm(false)
        showSuccess('Success', 'Slide updated successfully')
      },
      onError: (err: { response?: { data?: { detail?: string } } }) => {
        showError('Error', typeof err?.response?.data?.detail === 'string' ? err.response.data.detail : 'Failed to update slide')
      }
    }
  )

  const deleteMutation = useMutation(
    (id: number) => slideshowAPI.delete(id),
    {
      onSuccess: () => {
        queryClient.invalidateQueries('admin-slideshow')
        showSuccess('Success', 'Slide deleted successfully')
      },
      onError: () => {
        showError('Error', 'Failed to delete slide')
      }
    }
  )

  // One-click enable / disable a slide without opening the edit form. Mirrors
  // the same UX pattern used in the Gallery admin (Eye / EyeOff toggle).
  const toggleActiveMutation = useMutation(
    ({ id, is_active }: { id: number; is_active: boolean }) =>
      slideshowAPI.update(id, { is_active }),
    {
      onSuccess: (_data, variables) => {
        queryClient.invalidateQueries('admin-slideshow')
        showSuccess(
          'Success',
          variables.is_active ? 'Slide enabled — visible on the homepage' : 'Slide disabled — hidden from the homepage',
        )
      },
      onError: () => {
        showError('Error', 'Failed to update slide status')
      },
    }
  )

  const handleEdit = (slide: SlideshowSlide) => {
    setEditingId(slide.id)
    setValue('title', slide.title)
    setValue('description', slide.description || '')
    setValue('image_url', slide.image_url || slide.image_filename ? (slide.image_url || `/api/uploads/media/images/${slide.image_filename}`) : '')
    setValue('cta_text', slide.cta_text || '')
    setValue('cta_url', slide.cta_url || '')
    setValue('title_ar', slide.title_ar || '')
    setValue('description_ar', slide.description_ar || '')
    setValue('cta_text_ar', slide.cta_text_ar || '')
    setValue('starts_on', startFromApi(slide.starts_at))
    setValue('ends_on', endFromApi(slide.ends_at))
    setValue('display_order', slide.display_order)
    setValue('is_active', slide.is_active)
  }

  const handleCancel = () => {
    setEditingId(null)
    reset()
  }

  const onSubmit = (data: SlideForm) => {
    if (editingId) {
      updateMutation.mutate({ id: editingId, data })
    } else {
      createMutation.mutate(data)
    }
  }

  const { confirm, ConfirmationDialog } = useConfirmation()

  const handleDelete = async (id: number) => {
    const confirmed = await confirm({
      title: 'Delete Slide',
      message: 'Are you sure you want to delete this slide? This action cannot be undone.',
      confirmText: 'Delete',
      cancelText: 'Cancel',
      variant: 'danger'
    })
    if (confirmed) {
      deleteMutation.mutate(id)
    }
  }


  const handleOrderChange = async (slideId: number, direction: 'up' | 'down') => {
    const slide = slides?.find((s: SlideshowSlide) => s.id === slideId)
    if (!slide) return

    const sortedSlides = [...(slides || [])].sort((a, b) => a.display_order - b.display_order)
    const currentIndex = sortedSlides.findIndex((s) => s.id === slideId)
    
    if (direction === 'up' && currentIndex > 0) {
      const targetSlide = sortedSlides[currentIndex - 1]
      await Promise.all([
        slideshowAPI.update(slideId, { display_order: targetSlide.display_order }),
        slideshowAPI.update(targetSlide.id, { display_order: slide.display_order }),
      ])
      queryClient.invalidateQueries('admin-slideshow')
    } else if (direction === 'down' && currentIndex < sortedSlides.length - 1) {
      const targetSlide = sortedSlides[currentIndex + 1]
      await Promise.all([
        slideshowAPI.update(slideId, { display_order: targetSlide.display_order }),
        slideshowAPI.update(targetSlide.id, { display_order: slide.display_order }),
      ])
      queryClient.invalidateQueries('admin-slideshow')
    }
  }

  const saving = createMutation.isLoading || updateMutation.isLoading

  const openCreate = () => {
    setEditingId(null)
    reset()
    setShowForm(true)
  }

  const closeForm = () => {
    handleCancel()
    setShowForm(false)
  }

  if (isLoading) {
    return <LoadingBlock label="Loading slides…" />
  }

  const newButton = (
    <button type="button" onClick={openCreate} className="btn-primary gap-2">
      <Plus className="w-5 h-5" aria-hidden="true" />
      New slide
    </button>
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Slideshow"
        icon={ImageIcon}
        count={slides?.length}
        description="The homepage's first screen. Each active slide shows its photo, title, text and button beside the donation form, in display order (lowest first)."
        actions={newButton}
      />

      {slides && slides.length > 0 ? (
        <ul className="bg-white rounded-lg border border-gray-200 divide-y divide-gray-100">
          {[...slides]
            .sort((a, b) => a.display_order - b.display_order)
            .map((slide: SlideshowSlide) => (
              <li key={slide.id} className={`flex items-start gap-3 p-4 ${slide.is_active ? '' : 'bg-gray-50'}`}>
                <div className="flex flex-col">
                  <button
                    onClick={() => handleOrderChange(slide.id, 'up')}
                    className="p-1 text-gray-500 hover:text-primary-600"
                    title="Move up"
                    aria-label={`Move ${slide.title} up`}
                  >
                    <ArrowUp className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    onClick={() => handleOrderChange(slide.id, 'down')}
                    className="p-1 text-gray-500 hover:text-primary-600"
                    title="Move down"
                    aria-label={`Move ${slide.title} down`}
                  >
                    <ArrowDown className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                {/* Image Preview */}
                <div className={`shrink-0 ${!slide.is_active ? 'opacity-60' : ''}`}>
                  {slide.image_url || slide.image_filename ? (
                    <img
                      src={slide.image_url || (slide.image_filename ? `/api/uploads/media/images/${slide.image_filename}` : '')}
                      alt=""
                      className={`w-24 h-16 object-cover rounded ${!slide.is_active ? 'grayscale' : ''}`}
                      onError={(e) => {
                        e.currentTarget.src = ''
                        e.currentTarget.style.display = 'none'
                      }}
                    />
                  ) : (
                    <div className="w-24 h-16 bg-gray-200 rounded flex items-center justify-center">
                      <ImageIcon className="w-6 h-6 text-gray-400" aria-hidden="true" />
                    </div>
                  )}
                </div>

                {/* Slide Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-gray-900 truncate">{slide.title}</p>
                    <StatusBadge tone={slide.is_active ? 'success' : 'neutral'} icon={slide.is_active ? Eye : EyeOff}>
                      {slide.is_active ? 'Active' : 'Inactive'}
                    </StatusBadge>
                  </div>
                  {slide.description && (
                    <p className="text-sm text-gray-600 mt-1 line-clamp-2">{slide.description}</p>
                  )}
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                    <span>Order {slide.display_order}</span>
                    {!slide.is_active && <span>Hidden from homepage slideshow</span>}
                    {(() => {
                      const schedule = scheduleOf(slide)
                      return schedule && (
                        <span className={`inline-flex items-center gap-1 ${schedule.state === 'running' ? '' : 'font-medium text-amber-700'}`}>
                          <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                          {schedule.text}{schedule.state !== 'running' && ' · not on the homepage now'}
                        </span>
                      )
                    })()}
                    <span className={`inline-flex items-center gap-1 ${slide.title_ar ? '' : 'text-amber-700'}`}>
                      <Languages className="h-3.5 w-3.5" aria-hidden="true" />
                      {slide.title_ar ? 'Arabic ready' : 'No Arabic: photo only on /ar'}
                    </span>
                  </p>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => toggleActiveMutation.mutate({ id: slide.id, is_active: !slide.is_active })}
                    disabled={toggleActiveMutation.isLoading}
                    className={`p-2 rounded transition-colors ${
                      slide.is_active
                        ? 'text-amber-600 hover:text-amber-700 hover:bg-amber-50'
                        : 'text-green-600 hover:text-green-700 hover:bg-green-50'
                    }`}
                    title={slide.is_active ? 'Disable slide (hide from homepage)' : 'Enable slide (show on homepage)'}
                    aria-label={slide.is_active ? `Hide ${slide.title} from homepage` : `Show ${slide.title} on homepage`}
                  >
                    {slide.is_active ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                  </button>
                  <button
                    onClick={() => { handleEdit(slide); setShowForm(true) }}
                    className="p-2 text-gray-600 hover:text-primary-600 hover:bg-gray-100 rounded"
                    title="Edit slide"
                    aria-label={`Edit ${slide.title}`}
                  >
                    <Edit className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    onClick={() => handleDelete(slide.id)}
                    className="p-2 text-red-600 hover:text-red-700 hover:bg-red-50 rounded"
                    title="Delete slide"
                    aria-label={`Delete ${slide.title}`}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
        </ul>
      ) : (
        <EmptyState icon={ImageIcon} title="No slides yet." action={newButton} />
      )}

      {/* Create/Edit Form */}
      <Modal
        open={showForm}
        title={editingId ? 'Edit Slide' : 'Create New Slide'}
        size="lg"
        onClose={closeForm}
        footer={
          <>
            <button type="button" onClick={closeForm} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" form="slide-form" disabled={saving} className="btn-primary gap-2">
              <Save className="w-4 h-4" aria-hidden="true" />
              {saving ? 'Saving...' : editingId ? 'Update Slide' : 'Create Slide'}
            </button>
          </>
        }
      >
        <form id="slide-form" onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          <div>
            <label htmlFor="slide-title" className="label">Title *</label>
            <input
              id="slide-title"
              {...register('title', { required: true })}
              className="input-field"
              placeholder="Enter slide title"
            />
          </div>

          <div>
            <label htmlFor="slide-description" className="label">Description</label>
            <textarea
              id="slide-description"
              {...register('description')}
              rows={3}
              className="input-field"
              placeholder="Enter slide description"
            />
          </div>

          <MediaInput
            value={watch('image_url') || ''}
            onChange={(url) => setValue('image_url', url)}
            type="images"
            label="Image URL"
            placeholder="Enter image URL or select from library"
            required={true}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="slide-cta-text" className="label">Call-to-Action Button Text</label>
              <input
                id="slide-cta-text"
                {...register('cta_text')}
                className="input-field"
                placeholder="e.g., Donate Now"
              />
            </div>
            <div>
              <label htmlFor="slide-cta-url" className="label">Call-to-Action URL</label>
              <input
                id="slide-cta-url"
                {...register('cta_url')}
                className="input-field"
                placeholder="e.g., /projects/winter-blankets"
              />
            </div>
          </div>
          <p className="help-text -mt-3">
            Link the button to one appeal, a sponsorship page or a calculator. A button to plain /donate is not shown:
            the donation form already sits beside every slide. Leave both empty for no button.
          </p>

          <div className="border-t border-gray-100 pt-4 space-y-4">
            <div>
              <p className="text-sm font-semibold text-gray-900">Arabic version (shown on the /ar site)</p>
              <p className="help-text">Without an Arabic title, Arabic visitors see this slide's photo under the site's own Arabic heading.</p>
            </div>
            <div>
              <label htmlFor="slide-title-ar" className="label">Title (Arabic)</label>
              <input id="slide-title-ar" dir="rtl" {...register('title_ar')} className="input-field" />
            </div>
            <div>
              <label htmlFor="slide-description-ar" className="label">Description (Arabic)</label>
              <textarea id="slide-description-ar" dir="rtl" rows={2} {...register('description_ar')} className="input-field" />
            </div>
            <div>
              <label htmlFor="slide-cta-text-ar" className="label">Button text (Arabic)</label>
              <input id="slide-cta-text-ar" dir="rtl" {...register('cta_text_ar')} className="input-field" placeholder="تبرّع للحملة" />
              <p className="help-text">Uses the same link as the English button.</p>
            </div>
          </div>

          <div className="border-t border-gray-100 pt-4">
            <p className="text-sm font-semibold text-gray-900">When to show it (optional)</p>
            <p className="help-text mb-3">For a campaign: the slide goes up on the first day and comes down after the last, on its own. Leave empty to show it whenever it is active.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="slide-starts" className="label">First day</label>
                <input id="slide-starts" type="date" {...register('starts_on')} className="input-field" />
              </div>
              <div>
                <label htmlFor="slide-ends" className="label">Last day</label>
                <input id="slide-ends" type="date" {...register('ends_on')} className="input-field" />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-6">
            <div>
              <label htmlFor="slide-order" className="label">Display Order</label>
              <input
                id="slide-order"
                type="number"
                {...register('display_order', { valueAsNumber: true })}
                className="input-field w-28"
                placeholder="0"
              />
            </div>
            <label className="flex items-center gap-2 text-sm text-gray-700 pb-3">
              <input
                type="checkbox"
                {...register('is_active')}
                className="w-4 h-4 text-primary-600 border-gray-300 rounded focus:ring-primary-500"
              />
              Active
            </label>
          </div>
        </form>
      </Modal>

      <ConfirmationDialog />
    </div>
  )
}

export default AdminSlideshow

