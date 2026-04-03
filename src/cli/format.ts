import chalk from 'chalk'
import type { DeployedToken } from '../types.js'

export function formatEth(value: string | number): string {
  return Number(value).toFixed(6)
}

export function formatStatus(status: DeployedToken['status']): string {
  switch (status) {
    case 'active':
      return chalk.green('active')
    case 'dead':
      return chalk.red('dead')
    case 'pending':
      return chalk.yellow('pending')
  }
}

export function truncateAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`
}

export function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleString()
}

export function formatUsd(value: number): string {
  return `$${value.toLocaleString('en-US', { maximumFractionDigits: 0 })}`
}

export function tokenRow(token: Pick<DeployedToken, 'symbol' | 'address' | 'status' | 'volume24h' | 'totalFeesClaimedETH' | 'deployedAt'>): string[] {
  return [
    token.symbol,
    truncateAddress(token.address),
    formatStatus(token.status),
    formatUsd(token.volume24h),
    `${formatEth(token.totalFeesClaimedETH)} ETH`,
    formatDate(token.deployedAt),
  ]
}
