import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'fs'
import { resolve } from 'path'

// Seed uses the service role key to bypass RLS
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

if (!supabaseUrl || !serviceRoleKey) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local')
  process.exit(1)
}

const supabase = createClient(supabaseUrl, serviceRoleKey)

async function seed() {
  const filePath = resolve(process.cwd(), 'data/problems.json')
  const raw = readFileSync(filePath, 'utf-8')
  const problems = JSON.parse(raw)

  if (!Array.isArray(problems) || problems.length === 0) {
    console.log('No problems found in data/problems.json — nothing to seed.')
    return
  }

  console.log(`Seeding ${problems.length} problem(s)...`)

  const { error } = await supabase.from('problems').insert(problems)

  if (error) {
    console.error('Seed failed:', error.message)
    process.exit(1)
  }

  console.log(`Done. ${problems.length} problem(s) inserted.`)
}

seed()
