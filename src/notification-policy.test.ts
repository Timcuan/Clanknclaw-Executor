import { describe, expect, it } from 'vitest'
import { shouldSendNotification, type NotificationLevel, type NotificationThreshold } from './notification-policy.js'

describe('notification policy', () => {
  it('allows only action at action threshold', () => {
    expect(shouldSendNotification('action', 'action')).toBe(true)
    expect(shouldSendNotification('warning', 'action')).toBe(false)
    expect(shouldSendNotification('info', 'action')).toBe(false)
  })

  it('allows warning and action at warning threshold', () => {
    expect(shouldSendNotification('action', 'warning')).toBe(true)
    expect(shouldSendNotification('warning', 'warning')).toBe(true)
    expect(shouldSendNotification('info', 'warning')).toBe(false)
  })

  it('blocks all autonomous notifications at silent threshold', () => {
    const levels: NotificationLevel[] = ['action', 'warning', 'info']
    for (const level of levels) {
      expect(shouldSendNotification(level, 'silent')).toBe(false)
    }
  })

  it('allows all levels at info threshold', () => {
    const levels: NotificationLevel[] = ['action', 'warning', 'info']
    for (const level of levels) {
      expect(shouldSendNotification(level, 'info')).toBe(true)
    }
  })
})
