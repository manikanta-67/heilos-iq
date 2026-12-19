#!/usr/bin/env node
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const cssFiles = []
const declared = new Set()
const used = new Set()
const errors = []

function walk(directory) {
  if (!fs.existsSync(directory)) return
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name)
    if (entry.isDirectory()) walk(fullPath)
    else if (entry.isFile() && entry.name.endsWith('.css')) cssFiles.push(fullPath)
  }
}

walk(path.join(root, 'app'))
walk(path.join(root, 'styles'))
for (const file of cssFiles) {
  const relative = path.relative(root, file)
  const source = fs.readFileSync(file, 'utf8')
  for (const match of source.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)) declared.add(match[1])
  for (const match of source.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)/g)) used.add(match[1])
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, '')
  let depth = 0
  for (const character of withoutComments) {
    if (character === '{') depth += 1
    if (character === '}') depth -= 1
    if (depth < 0) { errors.push(`${relative}: unexpected closing brace`); break }
  }
  if (depth !== 0) errors.push(`${relative}: unbalanced CSS braces (depth ${depth})`)
}
const missing = [...used].filter((name) => !declared.has(name)).sort()
if (missing.length) errors.push(`Undefined custom properties: ${missing.join(', ')}`)
if (errors.length) {
  for (const error of errors) console.error(`FAIL: ${error}`)
  process.exit(1)
}
console.log(`CSS audit passed across ${cssFiles.length} files: ${declared.size} custom properties declared, ${used.size} referenced, no undefined variables, balanced braces.`)
