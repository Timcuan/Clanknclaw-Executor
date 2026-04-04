import React from 'react'

type Variant = 'green' | 'red' | 'yellow' | 'blue' | 'gray'

const variantClasses: Record<Variant, string> = {
  green: 'bg-green-900 text-green-300',
  red: 'bg-red-900 text-red-300',
  yellow: 'bg-yellow-900 text-yellow-300',
  blue: 'bg-blue-900 text-blue-300',
  gray: 'bg-gray-800 text-gray-300',
}

export function Badge({ label, variant = 'gray' }: { label: string; variant?: Variant }) {
  return (
    <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${variantClasses[variant]}`}>
      {label}
    </span>
  )
}
