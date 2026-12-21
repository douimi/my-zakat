/**
 * The sponsorship vocabulary, in both languages. One place, so the form, the
 * profile, the applicant's space and the sponsor's space all name a thing the
 * same way. Admin pages use the `.en` side.
 */
import { defineMessages, type Message } from '../../i18n'
import type { CaseStatus, DocType, FundingState, NeedCategory } from '../../utils/sponsorshipApi'

export const NEED_LABELS: Record<NeedCategory, Message> = defineMessages({
  food: { en: 'Food', ar: 'الغذاء' },
  rent: { en: 'Rent', ar: 'الإيجار' },
  utilities: { en: 'Water, electricity and gas', ar: 'الماء والكهرباء والغاز' },
  education: { en: 'Education', ar: 'التعليم' },
  health: { en: 'Health care', ar: 'الرعاية الصحية' },
  clothing: { en: 'Clothing', ar: 'الملابس' },
  transport: { en: 'Transport', ar: 'المواصلات' },
  other: { en: 'Other', ar: 'أخرى' },
  monthly_support: { en: 'Monthly support', ar: 'الدعم الشهري' },
})

/** The needs an applicant can list: every label except the monthly transfer. */
export const NEED_CATEGORIES = (Object.keys(NEED_LABELS) as NeedCategory[]).filter((c) => c !== 'monthly_support')

export const DOC_LABELS: Record<DocType, Message> = defineMessages({
  id_document: { en: 'Identity document', ar: 'وثيقة الهوية' },
  death_certificate: { en: 'Parent’s death certificate', ar: 'شهادة وفاة الأب أو الأم' },
  birth_certificate: { en: 'Child’s birth certificate', ar: 'شهادة ميلاد الطفل' },
  guardianship: { en: 'Guardianship document', ar: 'وثيقة الوصاية أو الكفالة' },
  school_certificate: { en: 'School certificate', ar: 'الشهادة المدرسية' },
  medical_report: { en: 'Medical report', ar: 'تقرير طبي' },
  income_proof: { en: 'Proof of income or need', ar: 'إثبات الدخل أو الحاجة' },
  residence_proof: { en: 'Proof of residence', ar: 'إثبات السكن' },
  association_mandate: { en: 'Letter of authorization from the association', ar: 'تفويض من الجمعية' },
  photo: { en: 'Photo', ar: 'صورة' },
  receipt: { en: 'Receipt', ar: 'إيصال' },
  other: { en: 'Other document', ar: 'وثيقة أخرى' },
})

/** Which documents to suggest per kind, required ones first. */
export const SUGGESTED_DOCS: Record<'family' | 'orphan', { type: DocType; required: boolean }[]> = {
  family: [
    { type: 'id_document', required: true },
    { type: 'income_proof', required: false },
    { type: 'residence_proof', required: false },
    { type: 'medical_report', required: false },
    { type: 'association_mandate', required: false },
    { type: 'other', required: false },
  ],
  orphan: [
    { type: 'birth_certificate', required: true },
    { type: 'death_certificate', required: true },
    { type: 'guardianship', required: false },
    { type: 'school_certificate', required: false },
    { type: 'medical_report', required: false },
    { type: 'association_mandate', required: false },
    { type: 'photo', required: false },
    { type: 'other', required: false },
  ],
}

/** How a status is explained to the person who filed the request. */
export const APPLICANT_STATUS: Record<CaseStatus, { label: Message; explain: Message; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' }> = {
  submitted: {
    label: { en: 'Received', ar: 'تم الاستلام' },
    explain: { en: 'We have your request. A member of our team will start reviewing it soon.', ar: 'وصلنا طلبك، وسيبدأ أحد أعضاء فريقنا دراسته قريبًا.' },
    tone: 'neutral',
  },
  under_review: {
    label: { en: 'Being reviewed', ar: 'قيد الدراسة' },
    explain: { en: 'Our team is checking the information and the documents.', ar: 'يتحقق فريقنا الآن من المعلومات والوثائق.' },
    tone: 'info',
  },
  info_requested: {
    label: { en: 'Information needed', ar: 'مطلوب معلومات إضافية' },
    explain: { en: 'We need something from you before we can continue. Our message is below.', ar: 'نحتاج منك إلى أمر قبل أن نتابع، وستجد رسالتنا أدناه.' },
    tone: 'warning',
  },
  approved: {
    label: { en: 'Approved', ar: 'تمت الموافقة' },
    explain: { en: 'Checked and approved. We are now preparing the anonymous profile that donors will see.', ar: 'تحققنا من الطلب ووافقنا عليه، ونُعدّ الآن الصفحة التي سيراها المتبرعون دون ما يكشف هويتكم.' },
    tone: 'success',
  },
  published: {
    label: { en: 'Open to sponsors', ar: 'متاح للكفلاء' },
    explain: { en: 'Donors can now see the anonymous profile and become sponsors.', ar: 'صار بإمكان المتبرعين الاطلاع على الصفحة، دون ما يكشف هويتكم، والتكفّل بها.' },
    tone: 'success',
  },
  paused: {
    label: { en: 'Temporarily paused', ar: 'متوقف مؤقتًا' },
    explain: { en: 'The profile is hidden from new donors for now. Existing sponsorships continue.', ar: 'الصفحة محجوبة عن المتبرعين الجدد مؤقتًا، والكفالات القائمة مستمرة.' },
    tone: 'warning',
  },
  rejected: {
    label: { en: 'Not accepted', ar: 'لم يُقبل' },
    explain: { en: 'We could not accept this request. The reason is below.', ar: 'تعذّر علينا قبول هذا الطلب، وتجد السبب أدناه.' },
    tone: 'danger',
  },
  closed: {
    label: { en: 'Closed', ar: 'مغلق' },
    explain: { en: 'This request is closed.', ar: 'تم إغلاق هذا الطلب.' },
    tone: 'neutral',
  },
}

export const FUNDING_LABELS: Record<FundingState, Message> = defineMessages({
  unfunded: { en: 'Waiting for a sponsor', ar: 'بانتظار كفيل' },
  partial: { en: 'Partly sponsored', ar: 'مكفول جزئيًا' },
  full: { en: 'Fully sponsored', ar: 'مكفول بالكامل' },
})

/** Lines of the applicant's timeline. */
export const TIMELINE_LABELS: Record<string, Message> = defineMessages({
  submitted: { en: 'Request filed', ar: 'تم تقديم الطلب' },
  resubmitted: { en: 'You sent the requested information', ar: 'أرسلت المعلومات المطلوبة' },
  start_review: { en: 'Review started', ar: 'بدأت دراسة الطلب' },
  request_info: { en: 'We asked for more information', ar: 'طلبنا معلومات إضافية' },
  approve: { en: 'Request approved', ar: 'تمت الموافقة على الطلب' },
  reject: { en: 'Request not accepted', ar: 'لم يُقبل الطلب' },
  publish: { en: 'Profile opened to sponsors', ar: 'فُتحت الصفحة للكفلاء' },
  pause: { en: 'Profile paused', ar: 'تم إيقاف الصفحة مؤقتًا' },
  close: { en: 'Request closed', ar: 'تم إغلاق الطلب' },
  reopen: { en: 'Request reopened', ar: 'أُعيد فتح الطلب' },
  document_uploaded: { en: 'Document received', ar: 'تم استلام وثيقة' },
  document_reviewed: { en: 'Document checked', ar: 'تمت مراجعة وثيقة' },
  sponsorship_started: { en: 'A sponsor signed up', ar: 'بدأ كافل جديد كفالته' },
})

export const GENDER_LABELS = defineMessages({
  male: { en: 'Boy', ar: 'ولد' },
  female: { en: 'Girl', ar: 'بنت' },
})

export const RELATION_LABELS = defineMessages({
  family: { en: 'Their family', ar: 'أسرته' },
  sibling: { en: 'Brother or sister', ar: 'أخ أو أخت' },
  child: { en: 'A child of this family', ar: 'طفل من هذه الأسرة' },
})
