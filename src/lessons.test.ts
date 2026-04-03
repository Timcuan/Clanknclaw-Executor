import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { rm, writeFile } from 'node:fs/promises'
import { LessonsManager } from './lessons.js'
import type { Lesson } from './types.js'

const TEST_FILE = 'data/test-lessons.json'

const lesson1: Lesson = {
  id: 'test-1',
  outcome: 'profitable',
  content: 'Tokens with >400% volume spike on GMGN deploy within 10 minutes perform better',
  role: 'SCREENER',
  pinned: false,
  createdAt: 1000,
  confidence: 0.8,
}

const lesson2: Lesson = {
  id: 'test-2',
  outcome: 'dead',
  content: 'BSC tokens with <200 holders rarely get sniper traction on Base',
  role: 'SCREENER',
  pinned: true,
  createdAt: 2000,
  confidence: 0.9,
}

describe('LessonsManager', () => {
  beforeEach(async () => {
    await writeFile(TEST_FILE, JSON.stringify({ lessons: [], thresholdHistory: [] }))
  })

  afterEach(async () => {
    await rm(TEST_FILE, { force: true })
  })

  it('addLesson and getAll round-trip', async () => {
    const mgr = new LessonsManager(TEST_FILE)
    await mgr.addLesson(lesson1)
    const lessons = await mgr.getAll()
    expect(lessons).toHaveLength(1)
    expect(lessons[0]?.content).toBe(lesson1.content)
  })

  it('getPinned returns only pinned lessons', async () => {
    const mgr = new LessonsManager(TEST_FILE)
    await mgr.addLesson(lesson1)
    await mgr.addLesson(lesson2)
    const pinned = await mgr.getPinned()
    expect(pinned).toHaveLength(1)
    expect(pinned[0]?.id).toBe('test-2')
  })

  it('getForRole returns role-matched + general lessons', async () => {
    const mgr = new LessonsManager(TEST_FILE)
    const managerLesson: Lesson = { ...lesson1, id: 'test-3', role: 'MANAGER' }
    await mgr.addLesson(lesson1)
    await mgr.addLesson(managerLesson)
    const screenerLessons = await mgr.getForRole('SCREENER')
    expect(screenerLessons.map((l) => l.id)).toContain('test-1')
    expect(screenerLessons.map((l) => l.id)).not.toContain('test-3')
  })

  it('getRecent returns N most recent by createdAt', async () => {
    const mgr = new LessonsManager(TEST_FILE)
    await mgr.addLesson(lesson1)
    await mgr.addLesson(lesson2)
    const recent = await mgr.getRecent(1)
    expect(recent[0]?.id).toBe('test-2') // createdAt: 2000 > 1000
  })

  it('buildPromptContext returns pinned + role + recent without duplicates', async () => {
    const mgr = new LessonsManager(TEST_FILE)
    await mgr.addLesson(lesson1)
    await mgr.addLesson(lesson2)
    const ctx = await mgr.buildPromptContext('SCREENER', 3)
    expect(ctx.length).toBeGreaterThan(0)
    const ids = ctx.map((l) => l.id)
    const unique = new Set(ids)
    expect(unique.size).toBe(ids.length)
  })
})

describe('LessonsManager.archiveOldLessons', () => {
  it('archives unpinned lessons older than 30 days', async () => {
    const tmpMain = `data/lessons-archive-test-main-${Date.now()}.json`
    const tmpArchive = `data/lessons-archive-test-arch-${Date.now()}.json`
    const mgr = new LessonsManager(tmpMain)

    // Add old unpinned lesson (35 days ago)
    await mgr.addLesson({
      id: '1',
      outcome: 'dead',
      content: 'old lesson',
      createdAt: Date.now() - 35 * 24 * 60 * 60 * 1000,
      pinned: false,
      role: 'GENERAL',
      confidence: 0.5,
    })
    // Add recent lesson
    await mgr.addLesson({
      id: '2',
      outcome: 'profitable',
      content: 'recent lesson',
      createdAt: Date.now(),
      pinned: false,
      role: 'GENERAL',
      confidence: 0.8,
    })
    // Add old PINNED lesson (40 days ago)
    await mgr.addLesson({
      id: '3',
      outcome: 'profitable',
      content: 'pinned old lesson',
      createdAt: Date.now() - 40 * 24 * 60 * 60 * 1000,
      pinned: true,
      role: 'GENERAL',
      confidence: 0.9,
    })

    await mgr.archiveOldLessons(tmpArchive)

    const remaining = await mgr.getAll()
    expect(remaining).toHaveLength(2) // recent + pinned old
    expect(remaining.find((l) => l.id === '1')).toBeUndefined() // archived
    expect(remaining.find((l) => l.id === '2')).toBeDefined()
    expect(remaining.find((l) => l.id === '3')).toBeDefined()

    const fs = await import('node:fs/promises')
    await fs.unlink(tmpMain).catch(() => {})
    await fs.unlink(tmpArchive).catch(() => {})
  })

  it('does not archive pinned lessons regardless of age', async () => {
    const tmpMain = `data/lessons-archive-test-pin-${Date.now()}.json`
    const tmpArchive = `data/lessons-archive-test-pin-arch-${Date.now()}.json`
    const mgr = new LessonsManager(tmpMain)

    await mgr.addLesson({
      id: '1',
      outcome: 'profitable',
      content: 'very old pinned',
      createdAt: Date.now() - 100 * 24 * 60 * 60 * 1000,
      pinned: true,
      role: 'GENERAL',
      confidence: 0.95,
    })

    await mgr.archiveOldLessons(tmpArchive)
    const remaining = await mgr.getAll()
    expect(remaining).toHaveLength(1)

    const fs = await import('node:fs/promises')
    await fs.unlink(tmpMain).catch(() => {})
    await fs.unlink(tmpArchive).catch(() => {})
  })

  it('appends to existing archive file', async () => {
    const tmpMain = `data/lessons-archive-test-append-${Date.now()}.json`
    const tmpArchive = `data/lessons-archive-test-append-arch-${Date.now()}.json`
    const mgr = new LessonsManager(tmpMain)

    // Pre-populate archive
    const fs = await import('node:fs/promises')
    await fs.writeFile(
      tmpArchive,
      JSON.stringify([
        {
          id: 'archived-old',
          outcome: 'dead',
          content: 'pre-existing archived lesson',
          createdAt: 1000,
          pinned: false,
          role: 'GENERAL',
          confidence: 0.3,
        },
      ])
    )

    // Add old unpinned lesson to main
    await mgr.addLesson({
      id: 'to-archive',
      outcome: 'dead',
      content: 'new old lesson',
      createdAt: Date.now() - 35 * 24 * 60 * 60 * 1000,
      pinned: false,
      role: 'GENERAL',
      confidence: 0.4,
    })

    await mgr.archiveOldLessons(tmpArchive)

    // Read archive and verify both lessons are there
    const archiveText = await fs.readFile(tmpArchive, 'utf-8')
    const archived = JSON.parse(archiveText) as typeof lesson1[]
    expect(archived).toHaveLength(2)
    expect(archived.some((l) => l.id === 'archived-old')).toBe(true)
    expect(archived.some((l) => l.id === 'to-archive')).toBe(true)

    await fs.unlink(tmpMain).catch(() => {})
    await fs.unlink(tmpArchive).catch(() => {})
  })
})
