export type NotificationLevel = 'action' | 'warning' | 'info'
export type NotificationThreshold = NotificationLevel | 'silent'

const notificationRank: Record<NotificationThreshold, number> = {
  silent: -1,
  action: 0,
  warning: 1,
  info: 2,
}

export function shouldSendNotification(
  level: NotificationLevel,
  threshold: NotificationThreshold,
): boolean {
  return notificationRank[level] <= notificationRank[threshold]
}
