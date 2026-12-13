import { supabase } from './supabaseClient'

/**
 * Kategorije određuju redosled kojim se artikli prikazuju u popisu.
 * Admin ih menja kroz Artikli -> Kategorije.
 */
export async function loadCategories() {
  // Redom od najnovije do najstarije baze: sa zakazanim datumom popisa (-21),
  // sa retkim popisivanjem (-11), pa osnovne kolone.
  const attempts = [
    'id, name, sort_order, is_active, count_every_days, last_count_on, count_due, count_on, count_shift',
    'id, name, sort_order, is_active, count_every_days, last_count_on, count_due, count_on',
    'id, name, sort_order, is_active, count_every_days, last_count_on, count_due',
    'id, name, sort_order, is_active',
  ]

  let data = null
  let lastError = null
  for (const columns of attempts) {
    const res = await supabase
      .from('categories')
      .select(columns)
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true })
    if (!res.error) {
      data = res.data
      lastError = null
      break
    }
    lastError = res.error
  }
  if (lastError) throw lastError
  // Starije baze nemaju kolonu `is_active` — tamo je sve vidljivo.
  return (data ?? []).map((c) => ({
    ...c,
    is_active: c.is_active !== false,
    count_every_days: Number(c.count_every_days ?? 0) || 0,
    last_count_on: c.last_count_on ?? null,
    count_due: c.count_due === true,
    count_on: c.count_on ?? null,
    count_shift: c.count_shift ?? null,
  }))
}

/** Razlika u danima između dva datuma zapisana kao „2026-10-02“. */
function daysBetween(fromISO, toISO) {
  const from = Date.parse(`${fromISO}T00:00:00`)
  const to = Date.parse(`${toISO}T00:00:00`)
  if (!Number.isFinite(from) || !Number.isFinite(to)) return Infinity
  return Math.round((to - from) / 86400000)
}

/**
 * Da li se ova grupa popisuje baš danas.
 *
 * Grupe sa `count_every_days = 0` se popisuju svaku smenu — to je obično.
 * Žestine stoje na 7 dana: tada se popisuju samo kad prođe nedelja od
 * poslednjeg popisa, ili kad admin zatraži popis dugmetom.
 */
const SHIFT_ORDER = { prva: 1, medjusmena: 2, druga: 3 }

export function isCountDue(category, dateISO, shift) {
  const every = Number(category?.count_every_days ?? 0)
  if (!(every > 0)) return true
  if (category.count_due) return true
  // Zakazan datum (Popisi → Raspored): važi dok se grupa ne popiše posle njega.
  if (
    category.count_on &&
    category.count_on <= dateISO &&
    (!category.last_count_on || category.last_count_on < category.count_on)
  ) {
    // Admin je izabrao smenu: tog dana važi tek od te smene nadalje.
    if (category.count_shift && category.count_on === dateISO && shift) {
      return (SHIFT_ORDER[shift] ?? 0) >= (SHIFT_ORDER[category.count_shift] ?? 0)
    }
    return true
  }
  if (!category.last_count_on) return true
  return daysBetween(category.last_count_on, dateISO) >= every
}

/** Da li je popis baš za ovu smenu zatražio admin (zakazan datum + smena, ili dugme , ili null ako se grupa popisuje svaku smenu. */
export function nextCountOn(category) {
  const every = Number(category?.count_every_days ?? 0)
  if (!(every > 0)) return null
  // Zakazani datum ima prednost dok se grupa ne popiše posle njega.
  if (category.count_on && (!category.last_count_on || category.last_count_on < category.count_on)) {
    return category.count_on
  }
  if (!category.last_count_on) return null
  const d = new Date(`${category.last_count_on}T00:00:00`)
  d.setDate(d.getDate() + every)
  return d.toISOString().slice(0, 10)
}

/** Nazivi grupa koje se danas NE popisuju — njima se početno prepisuje. */
export function carriedCategoryNames(categories, dateISO, shift) {
  return new Set(
    categories.filter((c) => c.is_active && !isCountDue(c, dateISO, shift)).map((c) => c.name),
  )
}

/** Nazivi grupa koje su sakrivene — njihovi artikli ne idu u popis. */
export function hiddenCategoryNames(categories) {
  return new Set(categories.filter((c) => !c.is_active).map((c) => c.name))
}

/**
 * Pravi funkciju za sortiranje naziva kategorija po zadatom redosledu.
 * Kategorije kojih nema u spisku (npr. stari snapshot u izveštaju) idu na kraj.
 */
export function categoryComparator(categories) {
  const index = new Map(categories.map((c, i) => [c.name, i]))
  return (a, b) => {
    const ia = index.has(a) ? index.get(a) : Number.MAX_SAFE_INTEGER
    const ib = index.has(b) ? index.get(b) : Number.MAX_SAFE_INTEGER
    return ia - ib || a.localeCompare(b, 'sr')
  }
}

/** Da li je popis baš za ovu smenu zatražio admin (zakazan datum + smena, ili dugme „Popiši sada“). */
export function adminAsksCount(category, dateISO, shift) {
  if (!(Number(category?.count_every_days) > 0) || !category.is_active) return false
  if (category.count_due) return true
  return !!(
    category.count_on &&
    category.count_on <= dateISO &&
    (!category.last_count_on || category.last_count_on < category.count_on) &&
    isCountDue(category, dateISO, shift)
  )
}
