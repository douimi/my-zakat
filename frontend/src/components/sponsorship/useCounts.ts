import { useCallback } from 'react'
import { useFormat, useLocale } from '../../i18n'

/**
 * Counted phrases. Arabic agrees the noun with the number in six ways
 * (zero, one, two, few = 3–10, many = 11–99, other), so "{n} years" cannot be
 * one template; CLDR's plural rules pick the form.
 */
export const useCounts = () => {
  const locale = useLocale()
  const { plural } = useFormat()

  const age = useCallback((n: number) => locale === 'ar'
    ? plural(n, { zero: 'أقل من سنة', one: 'سنة واحدة', two: 'سنتان', few: '{count} سنوات', many: '{count} سنة', other: '{count} سنة' })
    : plural(n, { one: '{count} year old', other: '{count} years old' }), [locale, plural])

  const household = useCallback((n: number) => locale === 'ar'
    ? plural(n, { one: 'فرد واحد', two: 'فردان', few: 'أسرة من {count} أفراد', many: 'أسرة من {count} فردًا', other: 'أسرة من {count} فرد' })
    : plural(n, { one: 'One person', other: 'Family of {count}' }), [locale, plural])

  const sponsors = useCallback((n: number) => locale === 'ar'
    ? plural(n, { zero: 'لا يوجد كفيل بعد', one: 'كفيل واحد', two: 'كفيلان', few: '{count} كفلاء', many: '{count} كفيلًا', other: '{count} كفيل' })
    : plural(n, { zero: 'no sponsor yet', one: 'one sponsor', other: '{count} sponsors' }), [locale, plural])

  const children = useCallback((n: number) => locale === 'ar'
    ? plural(n, { one: 'طفل واحد', two: 'طفلان', few: '{count} أطفال', many: '{count} طفلًا', other: '{count} طفل' })
    : plural(n, { one: 'one child', other: '{count} children' }), [locale, plural])

  const waitingChildren = useCallback((n: number) => locale === 'ar'
    ? plural(n, { one: 'طفل واحد ينتظر كفيلًا', two: 'طفلان ينتظران كفيلًا', few: '{count} أطفال ينتظرون كفيلًا', many: '{count} طفلًا ينتظرون كفيلًا', other: '{count} طفل ينتظرون كفيلًا' })
    : plural(n, { one: 'One child is waiting for a sponsor', other: '{count} children are waiting for a sponsor' }), [locale, plural])

  const waitingFamilies = useCallback((n: number) => locale === 'ar'
    ? plural(n, { one: 'أسرة واحدة تنتظر كفيلًا', two: 'أسرتان تنتظران كفيلًا', few: '{count} أسر تنتظر كفيلًا', many: '{count} أسرة تنتظر كفيلًا', other: '{count} أسرة تنتظر كفيلًا' })
    : plural(n, { one: 'One family is waiting for a sponsor', other: '{count} families are waiting for a sponsor' }), [locale, plural])

  /** "4 families" / "4 children" above a list of profiles. */
  const profiles = useCallback((n: number, kind: 'family' | 'orphan') => {
    if (kind === 'family') {
      return locale === 'ar'
        ? plural(n, { one: 'أسرة واحدة', two: 'أسرتان', few: '{count} أسر', many: '{count} أسرة', other: '{count} أسرة' })
        : plural(n, { one: 'One family', other: '{count} families' })
    }
    return locale === 'ar'
      ? plural(n, { one: 'طفل واحد', two: 'طفلان', few: '{count} أطفال', many: '{count} طفلًا', other: '{count} طفل' })
      : plural(n, { one: 'One child', other: '{count} children' })
  }, [locale, plural])

  return { age, household, sponsors, children, waitingChildren, waitingFamilies, profiles }
}
