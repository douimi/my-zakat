import { beforeEach, describe, expect, it } from 'vitest'
import {
  UploadHttpError, UploadRefused, openUpload, sendFile, uploadFiles,
  type Transport, type UploadMode, type UploadState,
} from '../resumableUpload'

const GRANULE = 256 * 1024
const MODE: UploadMode = {
  mode: 'drive', chunk_bytes: GRANULE, min_chunk_bytes: GRANULE,
  max_chunk_bytes: 4 * GRANULE, granule_bytes: GRANULE,
}

/** The server, in memory: acknowledges contiguous bytes, can drop requests. */
class FakeServer implements Transport {
  uploads = new Map<string, { size: number; received: number; secret: string; status: UploadState['status'] }>()
  opened = 0
  puts: Array<{ start: number; size: number }> = []
  /** Requests to fail with a network error before answering normally. */
  dropNext = 0
  /** Accept the chunk but lose the answer, once. */
  loseNextAnswer = false
  rejectFirstChunk = false

  async open(_proposalId: number, file: File) {
    const id = `u${++this.opened}`
    this.uploads.set(id, { size: file.size, received: 0, secret: `s-${id}`, status: 'open' })
    return { ...this.state(id), upload_secret: `s-${id}` }
  }

  state(id: string): UploadState {
    const u = this.uploads.get(id)!
    return {
      upload_id: id, status: u.status, bytes_received: u.received, size_bytes: u.size,
      ...(u.status === 'complete'
        ? { attachment: { id: 99, filename: 'f', content_type: 'image/png', kind: 'image' as const, size_bytes: u.size } }
        : {}),
    }
  }

  check(id: string, secret: string) {
    const u = this.uploads.get(id)
    if (!u || u.secret !== secret) throw new UploadHttpError(404, { detail: 'Upload not found.' })
    return u
  }

  async status(id: string, secret: string) {
    if (this.dropNext > 0) { this.dropNext--; throw new UploadHttpError(undefined, undefined) }
    this.check(id, secret)
    return this.state(id)
  }

  async put(id: string, secret: string, chunk: Blob, start: number, total: number) {
    if (this.dropNext > 0) { this.dropNext--; throw new UploadHttpError(undefined, undefined) }
    const u = this.check(id, secret)
    this.puts.push({ start, size: chunk.size })
    if (u.status !== 'open') throw new UploadHttpError(409, { detail: 'closed', ...this.state(id) })
    if (start === 0 && this.rejectFirstChunk) {
      u.status = 'rejected'
      throw new UploadHttpError(400, { detail: 'Only photos, videos and PDF documents can be attached.', status: 'rejected' })
    }
    if (start !== u.received) throw new UploadHttpError(409, { detail: 'Resume', ...this.state(id) })
    if (total !== u.size) throw new UploadHttpError(400, { detail: 'size' })
    u.received += chunk.size
    if (u.received === u.size) u.status = 'complete'
    if (this.loseNextAnswer) { this.loseNextAnswer = false; throw new UploadHttpError(undefined, undefined) }
    return this.state(id)
  }
}

const fileOf = (size: number, name = 'video.mp4') =>
  new File([new Uint8Array(size)], name, { type: 'video/mp4', lastModified: 1700000000000 })

const fast = { maxBackoffMs: 1 }

describe('resumable uploads', () => {
  let server: FakeServer
  beforeEach(() => {
    server = new FakeServer()
    localStorage.clear()
  })

  it('sends a file in whole-granule chunks and returns the attachment', async () => {
    const file = fileOf(3 * GRANULE + 100)
    const opened = await openUpload(7, file, server)
    const progress: number[] = []
    const attachment = await sendFile(7, opened, MODE, (p) => progress.push(p.sent), { transport: server, ...fast })
    expect(attachment.id).toBe(99)
    expect(server.uploads.get(opened.uploadId)!.received).toBe(file.size)
    // Every chunk but the last is a multiple of the granule.
    server.puts.slice(0, -1).forEach((p) => expect(p.size % GRANULE).toBe(0))
    expect(progress[progress.length - 1]).toBe(file.size)
  })

  it('keeps going through network failures without re-sending what arrived', async () => {
    const file = fileOf(4 * GRANULE)
    const opened = await openUpload(7, file, server)
    server.dropNext = 3
    await sendFile(7, opened, MODE, () => {}, { transport: server, ...fast })
    const starts = server.puts.map((p) => p.start)
    expect(new Set(starts).size).toBe(starts.length)
  })

  it('recovers when a chunk landed but its answer was lost', async () => {
    const file = fileOf(3 * GRANULE)
    const opened = await openUpload(7, file, server)
    server.loseNextAnswer = true
    const attachment = await sendFile(7, opened, MODE, () => {}, { transport: server, ...fast })
    expect(attachment.id).toBe(99)
    expect(server.uploads.get(opened.uploadId)!.received).toBe(file.size)
  })

  it('stops at once when the server refuses the file', async () => {
    server.rejectFirstChunk = true
    const file = fileOf(2 * GRANULE, 'setup.exe')
    const opened = await openUpload(7, file, server)
    await expect(sendFile(7, opened, MODE, () => {}, { transport: server, ...fast }))
      .rejects.toBeInstanceOf(UploadRefused)
    expect(server.puts).toHaveLength(1)
  })

  it('resumes the same file after a reload instead of starting again', async () => {
    const file = fileOf(4 * GRANULE)
    const first = await openUpload(7, file, server)
    const id = first.uploadId
    server.uploads.get(id)!.received = 2 * GRANULE   // what arrived before the page closed

    const again = await openUpload(7, fileOf(4 * GRANULE), server)   // chosen again
    expect(again.uploadId).toBe(id)
    expect(server.opened).toBe(1)
    await sendFile(7, again, MODE, () => {}, { transport: server, ...fast })
    expect(server.puts[0].start).toBe(2 * GRANULE)
  })

  it('opens every file before sending any chunk', async () => {
    const order: string[] = []
    const spy: Transport = {
      open: async (p, f) => { order.push(`open ${f.name}`); return server.open(p, f) },
      status: (i, s) => server.status(i, s),
      put: async (i, s, c, st, t) => { order.push('put'); return server.put(i, s, c, st, t) },
    }
    await uploadFiles(7, [fileOf(GRANULE, 'a.mp4'), fileOf(GRANULE, 'b.mp4')], MODE, () => {}, { transport: spy, ...fast })
    expect(order.slice(0, 2)).toEqual(['open a.mp4', 'open b.mp4'])
  })

  it('reports a refused file and carries on with the others', async () => {
    const events: string[] = []
    let first = true
    const picky: Transport = {
      open: (p, f) => server.open(p, f),
      status: (i, s) => server.status(i, s),
      put: async (i, s, c, st, t) => {
        if (first && st === 0) {
          first = false
          server.uploads.get(i)!.status = 'rejected'
          throw new UploadHttpError(400, { detail: 'not allowed', status: 'rejected' })
        }
        return server.put(i, s, c, st, t)
      },
    }
    const result = await uploadFiles(7, [fileOf(GRANULE, 'bad.exe'), fileOf(GRANULE, 'good.mp4')], MODE,
      (i, s) => { if ('done' in s) events.push(`done ${i}`); if ('refused' in s) events.push(`refused ${i}`) },
      { transport: picky, ...fast })
    expect(result.refused).toBe(1)
    expect(result.stored).toHaveLength(1)
    expect(events).toEqual(['refused 0', 'done 1'])
  })
})
