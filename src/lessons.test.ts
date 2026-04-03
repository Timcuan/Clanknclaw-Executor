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
