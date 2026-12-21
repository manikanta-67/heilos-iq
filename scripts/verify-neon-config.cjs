#!/usr/bin/env node
'use strict'

const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const errors = []
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')
const pkg = JSON.parse(read('package.json'))

for (const dependency of ['@neon/auth', '@neon/neon-js', '@neondatabase/serverless']) {
  if (!pkg.dependencies?.[dependency]) errors.push(`missing runtime dependency ${dependency}`)
}
for (const dependency of ['@supabase/ssr', '@supabase/supabase-js']) {
  if (pkg.dependencies?.[dependency]) errors.push(`retired Supabase runtime dependency remains: ${dependency}`)
}

const env = read('.env.example')
for (const variable of ['NEON_AUTH_BASE_URL=', 'NEON_DATA_API_URL=', 'NEON_AUTH_COOKIE_SECRET=', 'DATABASE_URL=']) {
  if (!env.includes(variable)) errors.push(`.env.example is missing ${variable}`)
}
if (/NEXT_PUBLIC_(NEON_AUTH_COOKIE_SECRET|DATABASE_URL|GEMINI_API_KEY|HINDSIGHT_API_KEY|MEMORY_WORKER_TOKEN)/.test(env)) {
  errors.push('a private secret is exposed with a NEXT_PUBLIC_ prefix')
}

const serverClient = read('lib/supabase/server.ts')
for (const required of ["@neon/neon-js/supabase", 'NEON_AUTH_BASE_URL', 'NEON_DATA_API_URL', 'Cookie: cookieHeader']) {
  if (!serverClient.includes(required)) errors.push(`Neon user-scoped client missing ${required}`)
}
const auth = read('lib/auth/server.ts')
for (const required of ["@neon/auth/next/server", 'NEON_AUTH_COOKIE_SECRET', 'sessionDataTtl']) {
  if (!auth.includes(required)) errors.push(`Managed Neon Auth setup missing ${required}`)
}
const admin = read('lib/server/neon-admin.ts')
for (const required of ["@neondatabase/serverless", 'DATABASE_URL', 'allowedTables', 'rpcArguments']) {
  if (!admin.includes(required)) errors.push(`server-only Neon admin adapter missing ${required}`)
}
if (!admin.includes('User-facing API reads/writes must continue through the Neon Data API client')) {
  errors.push('privileged maintenance and user-scoped queries are not separated')
}
if (read('proxy.ts').includes('@supabase/')) errors.push('request proxy still imports Supabase')
if (!read('app/api/auth/[...path]/route.ts').includes('auth.handler()')) errors.push('Neon Auth catch-all handler is missing')
if (!read('app/api/health/ready/route.ts').includes('SELECT 1 AS connected')) errors.push('database readiness probe is missing')

if (errors.length) {
  console.error(`Neon configuration verification failed (${errors.length}):`)
  errors.forEach((error) => console.error(`- ${error}`))
  process.exit(1)
}
console.log('Neon configuration verified: Managed Auth, RLS-aware Data API client, server-only maintenance adapter, private env values and database readiness probe.')
