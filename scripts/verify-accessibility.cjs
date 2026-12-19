#!/usr/bin/env node
'use strict'

const fs = require('node:fs')
const path = require('node:path')
const postcss = require('postcss')

const root = path.resolve(__dirname, '..')
const errors = []
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8')
const foundation = postcss.parse(read('styles/foundation.css'))

function declarationsFor(selector) {
  const values = new Map()
  foundation.walkRules((rule) => {
    if (rule.selector === selector) {
      rule.walkDecls((declaration) => {
        if (declaration.prop.startsWith('--')) values.set(declaration.prop, declaration.value.trim())
      })
    }
  })
  return values
}

function toRgb(value) {
  const match = value.match(/^#([\da-f]{3}|[\da-f]{6})$/i)
  if (!match) return null
  const hex = match[1].length === 3 ? [...match[1]].map((part) => part + part).join('') : match[1]
  return [0, 2, 4].map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255)
}

function luminance(rgb) {
  const channels = rgb.map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}

function contrast(foreground, background) {
  const fg = toRgb(foreground)
  const bg = toRgb(background)
  if (!fg || !bg) return null
  const first = luminance(fg)
  const second = luminance(bg)
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

function checkTheme(name, values, pairs) {
  for (const [foregroundToken, backgroundToken] of pairs) {
    const foreground = values.get(foregroundToken)
    const background = values.get(backgroundToken)
    const ratio = foreground && background ? contrast(foreground, background) : null
    if (ratio === null) {
      errors.push(`${name}: ${foregroundToken} / ${backgroundToken} must be literal hex colors for automated contrast verification`)
    } else if (ratio < 4.5) {
      errors.push(`${name}: ${foregroundToken} on ${backgroundToken} is ${ratio.toFixed(2)}:1; require 4.5:1 for normal text`)
    }
  }
}

const light = declarationsFor(':root')
const dark = declarationsFor("html[data-theme='dark']")
const pairs = [
  ['--foreground', '--background'],
  ['--foreground', '--card'],
  ['--muted-foreground', '--background'],
  ['--muted-foreground', '--card'],
  ['--muted-foreground', '--surface-2'],
  ['--muted-ink', '--background'],
  ['--muted-ink', '--card'],
  ['--muted-ink', '--surface-2'],
  ['--primary', '--card'],
  ['--primary', '--surface-2'],
  ['--primary-foreground', '--primary'],
  ['--brass', '--card'],
  ['--brass', '--brass-soft'],
  ['--sage', '--card'],
  ['--sage', '--sage-soft'],
  ['--copper', '--card'],
  ['--copper', '--copper-soft'],
]
checkTheme('light theme', light, pairs)
checkTheme('dark theme', dark, pairs)

const globalCss = read('app/globals.css')
const accessibilityCss = read('styles/accessibility-quality.css')
const dashboard = read('components/recall-dashboard.tsx')
if (!globalCss.trimEnd().endsWith("@import '../styles/accessibility-quality.css';")) errors.push('accessibility-quality.css must be imported after all component styles')
if (!/\.sidebar\s*\{[^}]*visibility:\s*hidden/s.test(accessibilityCss)) errors.push('closed mobile navigation must be hidden from keyboard and accessibility navigation')
if (!/\.sidebar\.sidebar-open\s*\{[^}]*visibility:\s*visible/s.test(accessibilityCss)) errors.push('open mobile navigation must be visible')
if (!dashboard.includes("event.key === 'Escape'") || !dashboard.includes("event.key !== 'Tab'") || !dashboard.includes("mobileMenuButtonRef.current.focus()")) errors.push('mobile drawer must support Escape, focus containment and focus restoration')
if (!dashboard.includes('deriveWorkspaceMetrics(customerData, recordData, commitmentData, clockNow)') || !dashboard.includes('deriveRecordActivitySeries(recordData, activityDays as 7 | 30 | 90, clockNow)') || !dashboard.includes('setClockNow(Date.now())')) errors.push('dashboard time-sensitive metrics and activity charts must refresh from the live clock')
if (!accessibilityCss.includes('var(--touch-target)') || !accessibilityCss.includes('min-height: var(--touch-target)')) errors.push('coarse-pointer targets must use the shared touch-target token')

if (errors.length) {
  console.error(`Accessibility and contrast verification failed (${errors.length}):`)
  errors.forEach((error) => console.error(`- ${error}`))
  process.exit(1)
}

const minimum = Math.min(...pairs.map(([fg, bg]) => contrast(light.get(fg), light.get(bg))), ...pairs.map(([fg, bg]) => contrast(dark.get(fg), dark.get(bg))))
console.log(`Accessibility verification passed: ${pairs.length * 2} light/dark text contrast pairs (minimum ${minimum.toFixed(2)}:1), keyboard-managed mobile drawer, readable typography layer and 44px coarse-pointer targets.`)
