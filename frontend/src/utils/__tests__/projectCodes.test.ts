import { describe, it, expect } from 'vitest'
import {
  donationAppealCode, folderCode, folderLabel, isAppealFolder, matchesCode, partnerProjectCode,
} from '../projectCodes'
import type { ProjectFolder } from '../mediaLibraryApi'

const folder = (o: Partial<ProjectFolder>): ProjectFolder => ({
  project_id: null, name: 'Water well', status: null, fileable: true,
  asset_count: 0, image_count: 0, video_count: 0, submitted_count: 0, ...o,
})

describe('project codes', () => {
  it('pads the id to four digits, and prefers a code the server sent', () => {
    expect(partnerProjectCode(7)).toBe('P-0007')
    expect(donationAppealCode(3)).toBe('A-0003')
    expect(partnerProjectCode(12345)).toBe('P-12345')
    expect(partnerProjectCode(7, 'P-0007')).toBe('P-0007')
    expect(donationAppealCode(3, null)).toBe('A-0003')
  })

  it('codes a media folder from its kind and id, and Unassigned not at all', () => {
    expect(folderCode(folder({ folder_id: '7', kind: 'proposal', project_id: 7 }))).toBe('P-0007')
    expect(folderCode(folder({ folder_id: 'f3', kind: 'fundraising', fundraising_project_id: 3 }))).toBe('A-0003')
    // Older servers: no kind, no fundraising id, only the folder id.
    expect(folderCode(folder({ folder_id: 'f3' }))).toBe('A-0003')
    expect(isAppealFolder(folder({ folder_id: 'f3' }))).toBe(true)
    // Oldest: no folder_id either, the proposal id alone.
    expect(folderCode(folder({ project_id: 5 }))).toBe('P-0005')
    expect(folderCode(folder({ folder_id: null, name: 'Unassigned' }))).toBeNull()
    expect(folderCode(folder({ folder_id: '7', code: 'P-0007' }))).toBe('P-0007')
    expect(folderLabel(folder({ project_id: 5 }))).toBe('P-0005 · Water well')
    expect(folderLabel(folder({ name: 'Unassigned' }))).toBe('Unassigned')
  })

  it('finds a code the way people type it', () => {
    for (const q of ['P-0007', 'p-0007', 'p7', 'P 7', '0007', '7', '#7']) expect(matchesCode(q, 'P-0007')).toBe(true)
    expect(matchesCode('A3', 'A-0003')).toBe(true)
    expect(matchesCode('A3', 'P-0003')).toBe(false)
    expect(matchesCode('70', 'P-0007')).toBe(false)
    expect(matchesCode('water', 'P-0007')).toBe(false)
    expect(matchesCode('', 'P-0007')).toBe(false)
  })
})
