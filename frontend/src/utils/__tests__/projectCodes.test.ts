import { describe, it, expect } from 'vitest'
import { folderCode, folderLabel, isAppealFolder, matchesCode, withCode } from '../projectCodes'
import type { ProjectFolder } from '../mediaLibraryApi'

const folder = (o: Partial<ProjectFolder>): ProjectFolder => ({
  project_id: null, name: 'Water well', status: null, fileable: true,
  asset_count: 0, image_count: 0, video_count: 0, submitted_count: 0, ...o,
})

describe('project codes', () => {
  it('uses the code the server sent and never makes one up from an id', () => {
    expect(folderCode(folder({ folder_id: '7', kind: 'proposal', project_id: 7, code: 'P12' }))).toBe('P12')
    expect(folderCode(folder({ folder_id: 'f3', kind: 'fundraising', fundraising_project_id: 3, code: 'P3' }))).toBe('P3')
    // A partner project not yet approved has no number: no code at all.
    expect(folderCode(folder({ folder_id: '7', kind: 'proposal', project_id: 7, code: null }))).toBeNull()
    expect(folderCode(folder({ project_id: 5 }))).toBeNull()
    expect(folderCode(folder({ folder_id: null, name: 'Unassigned' }))).toBeNull()
  })

  it('labels a folder with its code when it has one', () => {
    expect(folderLabel(folder({ project_id: 5, code: 'P5' }))).toBe('P5 · Water well')
    expect(folderLabel(folder({ project_id: 5 }))).toBe('Water well')
    expect(folderLabel(folder({ name: 'Unassigned' }))).toBe('Unassigned')
    expect(withCode('P9', 'Winter blankets')).toBe('P9 · Winter blankets')
    expect(withCode(null, 'Winter blankets')).toBe('Winter blankets')
  })

  it('tells an appeal folder from a partner project folder', () => {
    expect(isAppealFolder(folder({ folder_id: 'f3', kind: 'fundraising' }))).toBe(true)
    // Older servers: no kind, only the folder id.
    expect(isAppealFolder(folder({ folder_id: 'f3' }))).toBe(true)
    expect(isAppealFolder(folder({ folder_id: '7', kind: 'proposal' }))).toBe(false)
  })

  it('finds a code the way people type it', () => {
    for (const q of ['P7', 'p7', 'P 7', '#7', '7', '07', 'P-0007']) expect(matchesCode(q, 'P7')).toBe(true)
    expect(matchesCode('12', 'P12')).toBe(true)
    expect(matchesCode('1', 'P12')).toBe(false)
    expect(matchesCode('70', 'P7')).toBe(false)
    expect(matchesCode('A7', 'P7')).toBe(false)
    expect(matchesCode('water', 'P7')).toBe(false)
    expect(matchesCode('', 'P7')).toBe(false)
    expect(matchesCode('7', null)).toBe(false)
    expect(matchesCode('7', undefined)).toBe(false)
  })
})
