import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ProjectFolderList from '../ProjectFolderList'
import type { ProjectFolder } from '../../../utils/mediaLibraryApi'

const folder = (o: Partial<ProjectFolder>): ProjectFolder => ({
  project_id: null, name: '', status: 'active', fileable: true,
  asset_count: 0, image_count: 0, video_count: 0, submitted_count: 0, ...o,
})

describe('ProjectFolderList', () => {
  const folders = [
    folder({ folder_id: 'f3', kind: 'fundraising', fundraising_project_id: 3, code: 'P5', name: 'Winter blankets' }),
    folder({ folder_id: '7', kind: 'proposal', project_id: 7, code: 'P2', name: 'Water well', asset_count: 2, image_count: 2 }),
    folder({ folder_id: null, name: 'Unassigned', asset_count: 1, image_count: 1 }),
  ]

  it('groups folders under Partner projects then Donation appeals, each led by its code', () => {
    render(<ProjectFolderList folders={folders} selected={null} onSelect={vi.fn()} />)
    const text = document.body.textContent || ''
    expect(text.indexOf('Partner projects')).toBeGreaterThan(-1)
    expect(text.indexOf('Partner projects')).toBeLessThan(text.indexOf('Donation appeals'))
    expect(text.indexOf('Water well')).toBeLessThan(text.indexOf('Donation appeals'))
    expect(screen.getByRole('button', { name: /P2 · Water well/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /P5 · Winter blankets/ })).toBeInTheDocument()
    // No more "Fundraising" tag: the heading and the code say it.
    expect(screen.queryByText(/fundraising/i)).not.toBeInTheDocument()
  })

  it('opens a folder by its id', () => {
    const onSelect = vi.fn()
    render(<ProjectFolderList folders={folders} selected={null} onSelect={onSelect} />)
    fireEvent.click(screen.getByRole('button', { name: /winter blankets/i }))
    expect(onSelect).toHaveBeenCalledWith('f3')
    fireEvent.click(screen.getByRole('button', { name: /unassigned/i }))
    expect(onSelect).toHaveBeenCalledWith('unassigned')
  })
})
