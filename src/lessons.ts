import { readFile, writeFile } from 'node:fs/promises'
import type { Lesson, AgentRole } from './types.js'

interface LessonsStore {
  lessons: Lesson[]
  thresholdHistory: Array<{ timestamp: number; thresholds: Record<string, number> }>
}

export class LessonsManager {
  private file: string

  constructor(file = 'data/lessons.json') {
    this.file = file
  }

  private async read(): Promise<LessonsStore> {
    try {
      const raw = await readFile(this.file, 'utf-8')
      return JSON.parse(raw) as LessonsStore
    } catch {
      return { lessons: [], thresholdHistory: [] }
    }
  }

  private async write(store: LessonsStore): Promise<void> {
    await writeFile(this.file, JSON.stringify(store, null, 2))
  }

  async addLesson(lesson: Lesson): Promise<void> {
    const store = await this.read()
    store.lessons.push(lesson)
    await this.write(store)
  }

  async getAll(): Promise<Lesson[]> {
    return (await this.read()).lessons
  }

  async getPinned(): Promise<Lesson[]> {
    const { lessons } = await this.read()
    return lessons.filter((l) => l.pinned)
  }

  async getForRole(role: AgentRole): Promise<Lesson[]> {
    const { lessons } = await this.read()
    return lessons.filter((l) => l.role === role || l.role === 'GENERAL')
  }

  async getRecent(n: number): Promise<Lesson[]> {
    const { lessons } = await this.read()
    return [...lessons].sort((a, b) => b.createdAt - a.createdAt).slice(0, n)
  }

  async buildPromptContext(role: AgentRole, maxTotal = 10): Promise<Lesson[]> {
    const [pinned, roleMatched, recent] = await Promise.all([
      this.getPinned(),
      this.getForRole(role),
      this.getRecent(5),
    ])

    const seen = new Set<string>()
    const result: Lesson[] = []

    for (const lesson of [...pinned, ...roleMatched, ...recent]) {
      if (!seen.has(lesson.id) && result.length < maxTotal) {
        seen.add(lesson.id)
        result.push(lesson)
      }
    }

    return result
  }
}

export const lessons = new LessonsManager()

export async function addLesson(lesson: Lesson): Promise<void> {
  return lessons.addLesson(lesson)
}
