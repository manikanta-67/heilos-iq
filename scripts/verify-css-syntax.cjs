#!/usr/bin/env node
'use strict'

const fs = require('node:fs')
const path = require('node:path')
const postcss = require('postcss')
const root = path.resolve(__dirname, '..')
const cssFiles = []
const importFailures = []
let rules = 0
let declarations = 0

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
  try {
    const ast = postcss.parse(fs.readFileSync(file, 'utf8'), { from: file })
    ast.walkRules(() => { rules += 1 })
    ast.walkDecls(() => { declarations += 1 })
    ast.walkAtRules('import', (rule) => {
      const specifier = rule.params.trim().replace(/^['"]|['"]$/g, '')
      if (specifier.startsWith('.')) {
        const imported = path.resolve(path.dirname(file), specifier)
        if (!fs.existsSync(imported)) importFailures.push(`${path.relative(root, file)} imports missing stylesheet ${specifier}`)
      }
    })
  } catch (error) {
    importFailures.push(`${path.relative(root, file)}: ${error.message}`)
  }
}

if (importFailures.length) {
  importFailures.forEach((failure) => console.error(`FAIL: ${failure}`))
  process.exit(1)
}
console.log(`PostCSS syntax check passed: ${cssFiles.length} stylesheet files, ${rules} rules and ${declarations} declarations parsed; local imports resolve.`)
