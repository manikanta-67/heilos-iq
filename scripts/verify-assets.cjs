#!/usr/bin/env node
'use strict'

const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const roots = ['app', 'components', 'styles']
const references = new Set()
const errors = []

function walk(directory) {
  if (!fs.existsSync(directory)) return
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name)
    if (entry.isDirectory()) walk(file)
    else if (/\.(?:tsx?|css|mjs|js)$/.test(entry.name)) {
      const source = fs.readFileSync(file, 'utf8')
      const pattern = /(?:\bsrc\s*=\s*['"]|\burl\(\s*['"]?)(\/[^'"\s)]+)/g
      for (const match of source.matchAll(pattern)) {
        const value = match[1]
        if (!value || value.startsWith('//') || value.startsWith('/api/') || value.startsWith('/_next/')) continue
        const clean = decodeURIComponent(value.split(/[?#]/, 1)[0] ?? value)
        references.add(clean)
      }
    }
  }
}

for (const directory of roots) walk(path.join(root, directory))
for (const asset of references) {
  const target = path.join(root, 'public', asset.replace(/^\/+/, ''))
  if (!target.startsWith(path.join(root, 'public') + path.sep) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
    errors.push(`Referenced public asset is missing or escapes public/: ${asset}`)
  }
}

console.log(`Public asset audit: ${references.size} root-relative asset references checked.`)
if (errors.length) {
  errors.forEach((error) => console.error(`- ${error}`))
  process.exit(1)
}
console.log('All referenced root-relative public assets exist.')
