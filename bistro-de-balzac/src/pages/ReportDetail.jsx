import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { usePersistentState } from '../lib/persist'

import { useAuth } from '../context/AuthContext'
import { useToast, useToastOffset } from '../context/ToastContext'
import { supabase } from '../lib/supabaseClient'
import { createAnnouncement } from '../lib/announcements'
import { categoryComparator, loadCategories } from '../lib/categories'
import { heading, printDocument, statGrid, table, textBlock } from '../lib/print'
import CompareShifts from '../components/CompareShifts'
import DownloadIcon from '../components/DownloadIcon'
import Avatar from '../components/Avatar'
import MidMark from '../components/MidMark'
import ReportPicker from '../components/ReportPicker'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CategoryToggle,
  EmptyState,
  Field,
  FullPageLoader,
  Modal,
  MoneyInput,
  Textarea,
} from '../components/ui'
import {
  SHIFT_LABELS,
  SHIFT_SHORT,
  SHIFT_STYLES,
  STATUS_LABELS,
  STATUS_STYLES,
  countLabel,
  cx,
  errorMessage,
  formatDate,
  formatDateTime,
  formatMoney,
  formatQty,
  parseNumber,
} from '../lib/utils'

/**
 * Koliko fali (ili viška ima): upisano krajnje stanje naspram tačnog, koje je
 * admin izbrojao. Bez tačnog broja nema iznosa.
 */
function shortageOf(item) {
  if (item.check_qty === null || item.check_qty === undefined) return null
  const diff = Math.round((Number(item.qty_end) - Number(item.check_qty)) * 100) / 100
  if (diff > 0) return { label: 'manjak', amount: diff }
  if (diff < 0) return { label: 'višak', amount: -diff }
  return { label: 'tačno', amount: 0 }
}

/** Spisak radnika iz smene sa kvačicama — bira se kome se šalje. */
function StaffPick({ list, picked, onToggle, midIds }) {
  return (
    <ul className="divide-y divide-stone-100 rounded-2xl ring-1 ring-inset ring-stone-200">
      {list.map((entry) => {
        const pid = entry.profile.id
        const on = picked.has(pid)
        return (
          <li key={pid}>
            <button
              type="button"
              onClick={() => onToggle(pid)}
              aria-pressed={on}
              className="flex w-full items-center gap-3 px-3.5 py-3 text-left transition hover:bg-stone-50"
            >
              <span
                className={cx(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold transition',
                  on ? 'bg-brand-600 text-white' : 'bg-white text-transparent ring-1 ring-inset ring-stone-300',
                )}
                aria-hidden="true"
              >
                ✓
              </span>
              <span className="min-w-0 flex-1 text-sm font-semibold text-stone-900">
                {entry.profile.full_name}
                {midIds.has(pid) && <MidMark className="ml-2 align-middle" />}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export default function ReportDetail() {
  const { id } = useParams()
  const { isAdmin, profile } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  // Admin ima traku sa dugmadima iznad donje navigacije — obaveštenja idu iznad nje.
  useToastOffset(130, isAdmin)

  const [loading, setLoading] = useState(true)
  const [report, setReport] = useState(null)
  const [imageUrls, setImageUrls] = useState([])
  const [lightbox, setLightbox] = useState(null)
  const [working, setWorking] = useState(false)
  const [openCats, setOpenCats] = usePersistentState(`reportdetail.openCats.${id}`, () => new Set())
  const [returnOpen, setReturnOpen] = useState(false)
  const [manjakOpen, setManjakOpen] = useState(false)
  // Kome se šalje ispravka / manjak (id-jevi radnika iz smene).
  const [sendPicked, setSendPicked] = useState(() => new Set())
  // Šta je već poslato kome: Map(id radnika → { fix, manjak }). null = baza još nema te oznake.
  const [flags, setFlags] = useState(null)
  const [noteOpen, setNoteOpen] = useState(false)
  const [adminNote, setAdminNote] = useState('')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [staffOpen, setStaffOpen] = useState(false)
  const [compareOpen, setCompareOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [staffToRemove, setStaffToRemove] = useState(null) // radnik kome se traži potvrda uklanjanja
  const [allWorkers, setAllWorkers] = useState([])
  // Ko je tog dana radio međusmenu — pored imena stoji ikonica.
  const [midIds, setMidIds] = useState(() => new Set())
  const [midDraft, setMidDraft] = useState(() => new Set()) // ko se u uređivanju smene upisuje u međusmenu
  const [midVersion, setMidVersion] = useState(0)
  const [staffDraft, setStaffDraft] = useState([])
  const [categories, setCategories] = useState([])
  const [pickerOpen, setPickerOpen] = useState(false)
  // { profileId, name, full, value } — otvoren prozor za umanjenje dnevnice
  const [wageEdit, setWageEdit] = useState(null)

  const load = useCallback(async () => {
    /* Kolone za proveru stanja postoje tek posle skripte za bazu; bez nje se
       izveštaj učitava bez njih, pa ostaje upotrebljiv. */
    const build = (withCheck) =>
      supabase
      .from('shift_reports')
      .select(
        `
        *,
        creator:profiles!shift_reports_created_by_fkey ( id, full_name, email ),
        verifier:profiles!shift_reports_verified_by_fkey ( id, full_name ),
        noteAuthor:profiles!shift_reports_admin_note_by_fkey ( id, full_name ),
        staff:shift_report_staff ( wage_override, profile:profiles ( id, full_name, pay_model, daily_wage ) ),
        items:shift_report_items (
          id, item_id, item_name, unit, category,
          qty_start, qty_added, qty_new, qty_sold, qty_end, is_counter, count_mode, note${withCheck ? ', check_status, check_qty' : ''}
        ),
        images:report_images ( id, storage_path, created_at )
      `,
      )
      .eq('id', id)
      .maybeSingle()

    let { data, error } = await build(true)
    if (error && /check_(status|qty)/.test(error.message ?? '')) {
      ;({ data, error } = await build(false))
    }

    if (error) {
      toast.error(errorMessage(error))
      setLoading(false)
      return
    }
    if (!data) {
      setReport(null)
      setLoading(false)
      return
    }

    setReport(data)
    setAdminNote(data.admin_note ?? '')
    supabase
      .from('shift_report_staff')
      .select('profile_id, fix_requested, manjak_sent')
      .eq('report_id', data.id)
      .then(({ data: rows, error: flagError }) => {
        setFlags(
          flagError
            ? null
            : new Map(
                (rows ?? []).map((r) => [
                  r.profile_id,
                  { fix: !!r.fix_requested, manjak: !!r.manjak_sent },
                ]),
              ),
        )
      })

    // Bucket je privatan -> potreban je potpisani URL (traje 2 sata).
    if (data.images?.length) {
      const paths = data.images.map((img) => img.storage_path)
      const { data: signed, error: signError } = await supabase.storage
        .from('izvestaji')
        .createSignedUrls(paths, 60 * 60 * 2)

      if (signError) {
        console.error(signError)
        setImageUrls([])
      } else {
        setImageUrls(
          (signed ?? []).map((s, i) => ({
            id: data.images[i].id,
            url: s.signedUrl,
            path: data.images[i].storage_path,
          })),
        )
      }
    } else {
      setImageUrls([])
    }

    setLoading(false)
  }, [id, toast])

  useEffect(() => {
    if (!report?.report_date) return
    if (report.shift === 'medjusmena') {
      setMidIds(new Set((report.staff ?? []).map((s) => s.profile?.id).filter(Boolean)))
      return
    }
    let active = true
    supabase
      .from('report_summary')
      .select('staff_ids')
      .eq('report_date', report.report_date)
      .eq('shift', 'medjusmena')
      .then(({ data, error }) => {
        if (!active || error) return
        const ids = new Set()
        for (const row of data ?? []) for (const id of row.staff_ids ?? []) ids.add(id)
        setMidIds(ids)
      })
    return () => {
      active = false
    }
  }, [report?.id, report?.report_date, report?.shift, report?.staff?.length, midVersion])

  /* Ceo spisak artikala — da se vidi i ono što radnik nije popisao. */
  const [catalog, setCatalog] = useState([])

  // Dok smena traje, onaj ko je samo gleda vidi izmene kolega bez osvežavanja.
  const openForViewer = !isAdmin && report?.status === 'otvoren'
  useEffect(() => {
    if (!openForViewer) return undefined
    const timer = setInterval(load, 10000)
    return () => clearInterval(timer)
  }, [openForViewer, load])

  useEffect(() => {
    setLoading(true)
    load()
    loadCategories()
      .then(setCategories)
      .catch(() => setCategories([]))
    supabase
      .from('items')
      .select('id, name, category, unit, sort_order, is_active, is_counter, created_at')
      .order('sort_order', { ascending: true })
      .then(({ data }) => setCatalog(data ?? []))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  /**
   * Svi artikli u jednom spisku:
   *   - redovi iz izveštaja (popisani), i
   *   - aktivni artikli bez reda u izveštaju → „nije popisano“.
   * Artikal dodat u meni POSLE ove smene se ne vodi kao preskočen.
   */
  const allRows = useMemo(() => {
    if (!report) return []
    const order = new Map(catalog.map((c) => [c.id, c.sort_order]))

    const rows = (report.items ?? []).map((i) => ({
      ...i,
      key: i.id,
      missing: i.qty_end === null || i.qty_end === undefined,
      sort: order.get(i.item_id) ?? 99999,
    }))

    const counted = new Set((report.items ?? []).map((i) => i.item_id))
    for (const c of catalog) {
      if (counted.has(c.id) || !c.is_active) continue
      if (report.created_at && c.created_at && c.created_at > report.created_at) continue
      rows.push({
        key: `missing-${c.id}`,
        item_id: c.id,
        item_name: c.name,
        unit: c.unit,
        category: c.category,
        qty_start: null,
        qty_added: null,
        qty_new: null,
        qty_sold: null,
        qty_end: null,
        is_counter: !!c.is_counter,
        missing: true,
        sort: c.sort_order,
      })
    }
    return rows
  }, [report, catalog])

  const groupedItems = useMemo(() => {
    const map = new Map()
    for (const item of allRows) {
      const key = item.category || 'Ostalo'
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(item)
    }
    // Isti redosled kao u popisu: kategorije po Adminovom redu, artikli po sort_order.
    for (const list of map.values()) {
      list.sort((a, b) => a.sort - b.sort || a.item_name.localeCompare(b.item_name, 'sr'))
    }
    const compare = categoryComparator(categories)
    return Array.from(map.entries()).sort((a, b) => compare(a[0], b[0]))
  }, [allRows, categories])

  function toggleCat(category) {
    setOpenCats((prev) => {
      const next = new Set(prev)
      if (next.has(category)) next.delete(category)
      else next.add(category)
      return next
    })
  }

  /* Količina iz naziva: „Heineken 0,35“ → 0,35 l. Ako je u smeni prodato 2,
     ukupno je 0,70 l — dodatni obračun uz prodate artikle. */
  const volumeRows = useMemo(() => {
    const out = []
    for (const i of report?.items ?? []) {
      const sold = Number(i.qty_sold ?? 0)
      const m = String(i.item_name ?? '').match(/(\d+[.,]\d+)/)
      if (!m || !(sold > 0)) continue
      const size = parseFloat(m[1].replace(',', '.'))
      if (!(size > 0)) continue
      out.push({ name: i.item_name, size, sold, total: Math.round(size * sold * 100) / 100 })
    }
    return out
  }, [report])
  const volumeTotal = volumeRows.reduce((s, r) => s + r.total, 0)

  const soldTotal = useMemo(
    () => (report?.items ?? []).reduce((sum, i) => sum + Number(i.qty_sold ?? 0), 0),
    [report],
  )

  /* Filter popisa: sve / nije popisano / popisano, a nije prodato. */
  const [itemFilter, setItemFilter] = useState('sve') // 'sve' | 'nepopisano' | 'nije'

  // Nije prodat = popisan (ima krajnje stanje), a prodato je tačno 0.
  /* Artikli kod kojih je admin označio da se stanje ne poklapa. */
  const mismatches = useMemo(
    () => allRows.filter((i) => i.check_status === 'fali'),
    [allRows],
  )

  /* Sa kojim stanjem je počela sledeća smena — za artikle sa manjkom. */
  const [nextStart, setNextStart] = useState(() => new Map())
  const mismatchKey = mismatches.map((i) => i.id).join(',')
  useEffect(() => {
    if (!report?.id || mismatches.length === 0) {
      setNextStart(new Map())
      return undefined
    }
    let active = true
    supabase.rpc('next_shift_start', { p_report_id: report.id }).then(({ data, error }) => {
      if (!active || error) return
      setNextStart(new Map((data ?? []).map((r) => [r.item_name, r])))
    })
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report?.id, mismatchKey])

  const isUnsold = (i) => !i.missing && Number(i.qty_sold) === 0

  const itemCounts = useMemo(
    () => ({
      sve: allRows.length,
      nepopisano: allRows.filter((i) => i.missing).length,
      nije: allRows.filter(isUnsold).length,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allRows],
  )

  const visibleGroups = useMemo(() => {
    if (itemFilter === 'sve') return groupedItems
    const keep = itemFilter === 'nepopisano' ? (i) => i.missing : isUnsold
    return groupedItems
      .map(([cat, list]) => [cat, list.filter(keep)])
      .filter(([, list]) => list.length > 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupedItems, itemFilter])

  /* ---------------------------------------------------------------- */
  /*  Ko je radio u smeni — menja samo admin (od toga zavise dnevnice) */
  /* ---------------------------------------------------------------- */
  async function openStaffEditor() {
    const inShift = (report.staff ?? []).map((s) => s.profile?.id).filter(Boolean)
    setStaffDraft(inShift)
    setMidDraft(new Set(inShift.filter((pid) => midIds.has(pid))))
    setStaffOpen(true)

    if (allWorkers.length === 0) {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, daily_wage')
        .eq('is_deleted', false)
        .order('full_name')

      if (error) toast.error(errorMessage(error))
      else setAllWorkers(data ?? [])
    }
  }

  /* ---------------------------------------------------------------- */
  /*  Umanjena dnevnica za ovaj dan                                    */
  /*  Npr. radnik je došao kasnije — dobija manje SAMO za ovu smenu.    */
  /* ---------------------------------------------------------------- */
  function openWageEditor(entry) {
    setWageEdit({
      profileId: entry.profile.id,
      name: entry.profile.full_name,
      full: Number(entry.profile.daily_wage ?? 0),
      value: entry.wage_override === null || entry.wage_override === undefined
        ? ''
        : String(entry.wage_override),
    })
  }

  async function saveWage(override) {
    setWorking(true)
    const { error } = await supabase
      .from('shift_report_staff')
      .update({ wage_override: override })
      .eq('report_id', id)
      .eq('profile_id', wageEdit.profileId)
    setWorking(false)

    if (error) {
      toast.error(errorMessage(error))
      return
    }
    setWageEdit(null)
    toast.success(override === null ? 'Vraćena puna dnevnica.' : 'Dnevnica je umanjena za ovaj dan.')
    load()
  }

  /**
   * Admin proverava stanje artikla: ✓ (tačno) ili ✗ (ne poklapa se), uz tačan
   * broj. Ponovni klik na isto skida oznaku. Radnik vidi samo ishod.
   */
  async function setCheck(item, status, qty = null) {
    if (!item.id) return
    const payload = { check_status: status, check_qty: status === 'fali' ? qty : null }
    const { error } = await supabase.from('shift_report_items').update(payload).eq('id', item.id)
    if (error) {
      toast.error(errorMessage(error))
      return
    }
    setReport((r) => ({
      ...r,
      items: (r.items ?? []).map((i) => (i.id === item.id ? { ...i, ...payload } : i)),
    }))
  }

  /** Skida jednog radnika iz smene; obračun se preračunava sam. */
  async function removeFromShift(profileId) {
    setWorking(true)
    const { error } = await supabase
      .from('shift_report_staff')
      .delete()
      .eq('report_id', id)
      .eq('profile_id', profileId)
    setWorking(false)
    setStaffToRemove(null)

    if (error) {
      toast.error(errorMessage(error))
      return
    }
    toast.success('Uklonjen iz smene — dnevnica je preračunata.')
    load()
  }

  async function saveStaff() {
    setWorking(true)
    const current = (report.staff ?? []).map((s) => s.profile?.id).filter(Boolean)
    const toAdd = staffDraft.filter((id) => !current.includes(id))
    const toRemove = current.filter((id) => !staffDraft.includes(id))

    let error = null
    if (toRemove.length > 0) {
      const res = await supabase
        .from('shift_report_staff')
        .delete()
        .eq('report_id', id)
        .in('profile_id', toRemove)
      error = res.error
    }
    if (!error && toAdd.length > 0) {
      const res = await supabase
        .from('shift_report_staff')
        .insert(toAdd.map((profileId) => ({ report_id: id, profile_id: profileId })))
      error = res.error
    }
    if (!error && report.shift !== 'medjusmena') error = await syncMid(current)
    setWorking(false)

    if (error) {
      toast.error(errorMessage(error))
      return
    }
    setStaffOpen(false)
    setMidVersion((v) => v + 1)
    toast.success('Smena je izmenjena — dnevnice su preračunate.')
    load()
  }

  /**
   * Upisuje ili skida međusmenu onima koje je admin označio. Međusmena je poseban izveštaj
   * istog dana; ko je u njoj, radi i prvu i drugu smenu, pa se upisuje i u onu drugu.
   * Vraća grešku ili null.
   */
  async function syncMid(current) {
    const date = report.report_date
    const want = new Set([...midDraft].filter((pid) => staffDraft.includes(pid)))
    const addMid = [...want].filter((pid) => !midIds.has(pid))
    const dropMid = current.filter((pid) => midIds.has(pid) && !want.has(pid))
    if (addMid.length === 0 && dropMid.length === 0) return null

    const find = async (shiftName) => {
      const { data, error } = await supabase
        .from('shift_reports')
        .select('id')
        .eq('report_date', date)
        .eq('shift', shiftName)
        .limit(1)
      return { row: data?.[0] ?? null, error }
    }
    const addStaff = async (reportId, ids) => {
      const { error } = await supabase
        .from('shift_report_staff')
        .insert(ids.map((profileId) => ({ report_id: reportId, profile_id: profileId })))
      // Već upisan — nije greška.
      return error && error.code !== '23505' ? error : null
    }

    let { row: mid, error } = await find('medjusmena')
    if (error) return error

    if (addMid.length > 0) {
      if (!mid) {
        const created = await supabase
          .from('shift_reports')
          .insert({ report_date: date, shift: 'medjusmena', created_by: profile.id, status: 'otvoren' })
          .select('id')
          .single()
        if (created.error) return created.error
        mid = created.data
        // Međusmena prati stanje smene iz koje je upisana (da ne ostane večito u toku).
        if (report.status !== 'otvoren') {
          await supabase.from('shift_reports').update({ status: report.status }).eq('id', mid.id)
        }
      }
      error = await addStaff(mid.id, addMid)
      if (error) return error

      // Ko radi međusmenu radi i drugu smenu tog dana (ako postoji).
      const other = await find(report.shift === 'prva' ? 'druga' : 'prva')
      if (other.row) {
        error = await addStaff(other.row.id, addMid)
        if (error) return error
      }
    }

    if (dropMid.length > 0 && mid) {
      const res = await supabase
        .from('shift_report_staff')
        .delete()
        .eq('report_id', mid.id)
        .in('profile_id', dropMid)
      if (res.error) return res.error
    }
    return null
  }

  const staffIds = () => (report?.staff ?? []).map((s) => s.profile?.id).filter(Boolean)

  function openSend(kind) {
    const all = new Set(staffIds())
    // Već poslato nekima? Počinje od njih; inače su svi štiklirani.
    const sent = flags
      ? new Set([...flags].filter(([, f]) => (kind === 'manjak' ? f.manjak : f.fix)).map(([pid]) => pid))
      : new Set()
    setSendPicked(sent.size > 0 ? sent : all)
    if (kind === 'manjak') setManjakOpen(true)
    else setReturnOpen(true)
  }

  function toggleSend(pid) {
    setSendPicked((prev) => {
      const next = new Set(prev)
      if (next.has(pid)) next.delete(pid)
      else next.add(pid)
      return next
    })
  }

  /** Upisuje svakom radniku iz smene da li je izabran. Vraća grešku ili null. */
  async function writeFlags(column, picked) {
    const results = await Promise.all(
      staffIds().map((pid) =>
        supabase
          .from('shift_report_staff')
          .update({ [column]: picked.has(pid) })
          .eq('report_id', id)
          .eq('profile_id', pid),
      ),
    )
    return results.find((r) => r.error)?.error ?? null
  }

  async function sendBack() {
    if (sendPicked.size === 0) {
      toast.error('Izaberi bar jednog radnika.')
      return
    }
    setWorking(true)
    const err = await writeFlags('fix_requested', sendPicked)
    setWorking(false)
    // Bez skripte -29 nema oznaka — popis se vraća kao pre, svima iz smene.
    if (err && !/fix_requested/.test(err.message ?? '')) {
      toast.error(errorMessage(err))
      return
    }
    changeStatus('vracen', adminNote.trim())
  }

  async function sendManjak() {
    if (sendPicked.size === 0) {
      toast.error('Izaberi bar jednog radnika.')
      return
    }
    setWorking(true)
    const err = await writeFlags('manjak_sent', sendPicked)
    setWorking(false)
    if (err) {
      toast.error(errorMessage(err, 'Manjak nije poslat. Da li je puštena skripta -29?'))
      return
    }
    // Svaki radnik kome je manjak tek sada poslat dobija i obaveštenje koje iskoči u aplikaciji.
    const already = new Set(
      flags ? [...flags].filter(([, f]) => f.manjak).map(([pid]) => pid) : [],
    )
    const lines = mismatches.map((i) => {
      const gap = shortageOf(i)
      const detail = gap && gap.amount ? ` — ${gap.label} ${formatQty(gap.amount)}` : ''
      return `${i.item_name}${detail}`
    })
    const title = `Manjak u smeni ${formatDate(report.report_date)} (${SHIFT_SHORT[report.shift] ?? report.shift})`
    const body = `${lines.join('\n')}\n\nSve vidiš u Profil → Moji izveštaji.`
    let notified = 0
    for (const pid of sendPicked) {
      if (already.has(pid)) continue
      try {
        await createAnnouncement(
          {
            kind: 'poruka',
            title,
            body,
            icon: '⚠️',
            image_path: null,
            effect: 'bez',
            target_profile_id: pid,
            subject_id: pid,
          },
          profile.id,
        )
        notified += 1
      } catch (e) {
        console.error(e)
      }
    }
    setManjakOpen(false)
    toast.success(
      `Manjak je poslat: ${countLabel(sendPicked.size, 'radnik')}${notified > 0 ? ' i stiglo im je obaveštenje' : ''}.`,
    )
    load()
  }

  async function changeStatus(status, note = null) {
    setWorking(true)
    const payload = { status }
    if (note !== null) payload.admin_note = note

    const { error } = await supabase.from('shift_reports').update(payload).eq('id', id)
    setWorking(false)

    if (error) {
      toast.error(errorMessage(error))
      return
    }
    toast.success(
      status === 'potvrdjen' ? 'Popis je potvrđen. ✅' : 'Popis je vraćen na ispravku.',
    )
    setReturnOpen(false)
    load()
  }

  /** Poruka radniku — Admin je piše kad god hoće, ne samo pri vraćanju. */
  async function saveAdminNote() {
    setWorking(true)
    const { error } = await supabase
      .from('shift_reports')
      .update({ admin_note: adminNote.trim() })
      .eq('id', id)
    setWorking(false)

    if (error) {
      toast.error(errorMessage(error))
      return
    }
    setNoteOpen(false)
    toast.success(adminNote.trim() ? 'Poruka je sačuvana.' : 'Poruka je obrisana.')
    load()
  }

  async function handleDelete() {
    setWorking(true)
    // Ne briše se odmah: popis ide u korpu i 12 sati može da se vrati
    // (Pregled → Obrisani popisi). Slike ostaju dok se korpa ne isprazni.
    const { error } = await supabase.rpc('trash_report', { p_id: id })
    setWorking(false)

    if (error) {
      toast.error(errorMessage(error))
      return
    }
    toast.success('Popis je obrisan — 12 sati možeš da ga vratiš iz Pregleda.')
    navigate('/', { replace: true })
  }

  /**
   * Radnik vidi ceo popis i sve podatke i posle potvrde — zato nema
   * zaključavanja. (Vrati na `!isAdmin && report?.status === 'potvrdjen'`
   * ako opet treba sakriti iznose potvrđenih popisa.)
   */
  const lockedForWorker = false

  /** Popis ove smene na papiru — `parts` bira šta ulazi. */
  function printReport(parts) {
    const has = (key) => parts.includes(key)

    const columns = [
      { label: 'Artikal' },
      { label: 'Jed.', width: '9%' },
      { label: 'Početno', align: 'right', width: '11%' },
      { label: 'Dodato', align: 'right', width: '11%' },
      { label: 'Novo', align: 'right', width: '11%' },
      { label: 'Prodato', align: 'right', width: '11%' },
      { label: 'Krajnje', align: 'right', width: '11%' },
    ]

    const rows = []
    for (const [category, catItems] of groupedItems) {
      const catSold = catItems.reduce((s, i) => s + Number(i.qty_sold ?? 0), 0)
      rows.push({ kind: 'group', label: category, right: `prodato ${formatQty(catSold)}` })
      for (const item of catItems) {
        rows.push({
          muted: item.missing,
          cells: [
            item.item_name,
            item.unit,
            formatQty(item.qty_start),
            // Brojač se ne dopunjava — te dve kolone kod njega nemaju smisla.
            item.is_counter ? '—' : formatQty(item.qty_added),
            item.is_counter ? '—' : formatQty(item.qty_new),
            { value: formatQty(item.qty_sold), strong: !item.missing },
            formatQty(item.qty_end),
          ],
        })
      }
    }
    rows.push({
      kind: 'total',
      cells: [
        'Ukupno prodato',
        '',
        '',
        '',
        '',
        formatQty(soldTotal),
        '',
      ],
    })

    /* Uz ime ide i umanjena dnevnica, ako je za taj dan upisana — da se na
       papiru vidi zašto je nekome manje. */
    const staffLine =
      staffList.length > 0
        ? staffList
            .map((s) =>
              isAdmin && s.wage_override !== null && s.wage_override !== undefined
                ? `${s.profile.full_name} (${formatMoney(s.wage_override, false)})`
                : s.profile.full_name,
            )
            .join(', ')
        : '—'

    printDocument({
      title: `Popis smene — ${formatDate(report.report_date)}`,
      subtitle: `${SHIFT_LABELS[report.shift]} · ${STATUS_LABELS[report.status] ?? report.status}`,
      meta: [
        { label: 'U smeni', value: staffLine },
        report.status === 'potvrdjen' && report.verified_at
          ? { label: 'Potvrdio', value: `${report.verifier?.full_name || 'Admin'}, ${formatDateTime(report.verified_at)}` }
          : null,
      ],
      content: [
        has('obracun')
          ? statGrid([
              lockedForWorker
                ? null
                : { label: 'Pazar', value: formatMoney(report.total_amount, false), sub: 'RSD' },
              lockedForWorker
                ? null
                : { label: 'Kartice', value: formatMoney(report.card_amount, false), sub: 'RSD' },
              lockedForWorker
                ? null
                : {
                    label: 'Predato',
                    value: formatMoney(report.cash_amount, false),
                    sub: 'pazar − kartice',
                  },
              {
                label: 'Popisano',
                value: `${itemCounts.sve - itemCounts.nepopisano}/${itemCounts.sve}`,
                sub: 'artikala',
              },
              {
                label: 'Dnevna obaveza',
                value: report.daily_task_done ? 'urađena' : 'nije',
                sub: countLabel(imageUrls.length, 'slika'),
              },
            ])
          : '',
        has('napomene') ? textBlock('Napomena radnika', report.note) : '',
        has('napomene')
          ? textBlock(
              `Poruka admina${report.noteAuthor?.full_name ? ` · ${report.noteAuthor.full_name}` : ''}`,
              report.admin_note,
            )
          : '',
        has('popis') ? heading('Popis artikala', `ukupno prodato ${formatQty(soldTotal)}`) : '',
        has('popis') ? table({ columns, rows, empty: 'Popis je prazan.' }) : '',
      ].join(''),
    })
  }

  if (loading) return <FullPageLoader />

  if (!report) {
    return (
      <Card>
        <EmptyState
          icon="🔍"
          title="Izveštaj nije pronađen"
          description="Možda je obrisan ili nemaš pristup ovom izveštaju."
          action={<Button onClick={() => navigate('/')}>Nazad na početnu</Button>}
        />
      </Card>
    )
  }

  const isOwner = report.created_by === profile?.id
  // Ko sme da vidi ispravku / manjak: admin uvek; radnik samo ako je izabran.
  // Dok baza nema oznake (ili ih niko nije dobio za ispravku), važi staro: svi iz smene.
  const myFlag = flags?.get(profile?.id)
  const anyFix = flags ? [...flags.values()].some((f) => f.fix) : false
  const fixForMe = flags === null || !anyFix || !!myFlag?.fix
  const manjakForMe = isAdmin || flags === null || !!myFlag?.manjak
  // Oznaka „Manjak“ umesto stanja izveštaja: admin je vidi kad je manjak poslat, radnik ako je poslat njemu.
  const manjakShown =
    mismatches.length > 0 &&
    (isAdmin ? flags === null || [...flags.values()].some((f) => f.manjak) : manjakForMe)
  const sentTo = (key) =>
    flags
      ? [...flags]
          .filter(([, f]) => f[key])
          .map(([pid]) => (report.staff ?? []).find((s) => s.profile?.id === pid)?.profile?.full_name)
          .filter(Boolean)
      : []
  // Prvo oni koji su radili smenu, pa na kraju oni sa međusmenom.
  const staffList = (report.staff ?? [])
    .filter((s) => s.profile?.id)
    .sort(
      (a, b) =>
        Number(midIds.has(a.profile.id)) - Number(midIds.has(b.profile.id)) ||
        String(a.profile.full_name).localeCompare(String(b.profile.full_name)),
    )

  return (
    <div className="space-y-4 pb-28">
      {/* ---------- Zaglavlje ---------- */}
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3 p-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-extrabold text-stone-900">
                {formatDate(report.report_date)}
              </h1>
              <Badge className={SHIFT_STYLES[report.shift] ?? SHIFT_STYLES.prva}>
                {SHIFT_LABELS[report.shift]}
              </Badge>
              {manjakShown ? (
                <Badge className="bg-rose-100 text-rose-700 ring-rose-600/20">Manjak</Badge>
              ) : (
                <Badge className={STATUS_STYLES[report.status]}>{STATUS_LABELS[report.status]}</Badge>
              )}
            </div>
            {/* Samo vreme. Ko je radio smenu piše ispod („U smeni radili“) — onaj
                ko ju je otvorio ne mora da bude među njima. */}
            <p className="mt-1 text-[12px] text-stone-400">{formatDateTime(report.created_at)}</p>
            {report.status === 'potvrdjen' && report.verified_at && (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[12px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
                <span aria-hidden="true">✓</span>
                Potvrdio {report.verifier?.full_name || 'admin'} · {formatDateTime(report.verified_at)}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {/* Potvrđen popis radnik ne preuzima — nema šta da se odštampa. */}
            {!lockedForWorker && (
              <Button
                variant="secondary"
                size="sm"
                aria-label="Preuzmi popis"
                title="Preuzmi"
                onClick={() => setPickerOpen(true)}
              >
                <DownloadIcon />
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => navigate(-1)}>
              ← Nazad
            </Button>
          </div>
        </div>

        {lockedForWorker ? (
          /* Potvrđen popis — radnik više ne vidi iznose. */
          <div className="border-t border-stone-200 p-4">
            <p className="eyebrow">
              Obračun smene
            </p>
            <p className="mt-1.5 text-sm text-stone-500">
              Popis je potvrđen — iznose od sada vidi samo admin.
            </p>
          </div>
        ) : (
          <div className="border-t border-stone-200 p-4">
            <p className="eyebrow">Obračun smene</p>

            {/* Pazar je veliki broj; ispod njega traka koliko je keš (predato) a koliko kartice. */}
            {(() => {
              const total = Number(report.total_amount ?? 0)
              const cash = Number(report.cash_amount ?? 0)
              const card = Number(report.card_amount ?? 0)
              const cashShare = total > 0 ? Math.min(100, Math.max(0, (cash / total) * 100)) : 0
              return (
                <div className="mt-3 rounded-2xl bg-ink px-4 py-4 text-white">
                  <p className="eyebrow text-stone-400">Pazar</p>
                  <p className="mt-0.5 text-4xl font-extrabold tabular-nums tracking-tight">
                    {formatMoney(total, false)}
                  </p>
                  <div
                    className="mt-3 flex h-2 overflow-hidden rounded-full bg-white/15"
                    role="img"
                    aria-label={`Predato ${Math.round(cashShare)}%, kartice ${total > 0 ? 100 - Math.round(cashShare) : 0}%`}
                  >
                    <div className="h-full bg-brand-500" style={{ width: `${cashShare}%` }} />
                    <div className="h-full bg-white/80" style={{ width: `${total > 0 ? 100 - cashShare : 0}%` }} />
                  </div>
                </div>
              )
            })()}

            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-brand-50 px-4 py-3 ring-1 ring-inset ring-brand-600/20">
                <p className="text-[10px] font-bold uppercase tracking-wide text-brand-700">Predato</p>
                <p className="mt-0.5 text-xl font-extrabold tabular-nums text-brand-700">
                  {formatMoney(report.cash_amount, false)}
                </p>
              </div>
              <div className="rounded-2xl bg-stone-100 px-4 py-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-stone-500">Kartice</p>
                <p className="mt-0.5 text-xl font-extrabold tabular-nums text-stone-900">
                  {formatMoney(report.card_amount, false)}
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="border-t border-stone-200 px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <p className="eyebrow">
              U smeni radili
            </p>
            {isAdmin && (
              <Button variant="ghost" size="sm" onClick={openStaffEditor}>
                Izmeni
              </Button>
            )}
          </div>
          {/* Radnik vidi samo imena. Admin vidi i dnevnicu za taj dan, sa
              dugmetom kojim je umanjuje baš za ovu smenu. */}
          {isAdmin ? (
            staffList.length > 0 ? (
              <ul className="mt-1.5 divide-y divide-stone-100">
                {staffList.map((entry) => {
                  const cut = entry.wage_override !== null && entry.wage_override !== undefined
                  const plata = entry.profile?.pay_model === 'plata'
                  return (
                    <li key={entry.profile.id} className="py-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 flex-1 items-center gap-2.5 text-sm font-semibold text-stone-800">
                        <Avatar
                          name={entry.profile.full_name}
                          className="h-8 w-8 shrink-0 bg-stone-200 text-[11px] text-stone-700"
                        />
                        <span className="truncate">{entry.profile.full_name}</span>
                        {midIds.has(entry.profile.id) && <MidMark />}
                      </span>
                      {!plata && (
                        <span className="shrink-0 text-[13px] tabular-nums">
                          {cut ? (
                            <>
                              <span className="text-stone-400 line-through">
                                {formatMoney(entry.profile.daily_wage, false)}
                              </span>{' '}
                              <b className="text-rose-600">
                                {formatMoney(entry.wage_override, false)}
                              </b>
                            </>
                          ) : (
                            <span className="text-stone-500">
                              {formatMoney(entry.profile.daily_wage, false)}
                            </span>
                          )}
                        </span>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="shrink-0"
                        onClick={() => openWageEditor(entry)}
                      >
                        {cut ? 'Izmeni' : 'Umanji'}
                      </Button>
                      {/* Uklanja radnika iz smene — gubi dnevnicu za ovaj dan. */}
                      <button
                        type="button"
                        onClick={() =>
                          setStaffToRemove((p) => (p === entry.profile.id ? null : entry.profile.id))
                        }
                        aria-label={`Ukloni ${entry.profile.full_name} iz smene`}
                        title="Ukloni iz smene"
                        className="shrink-0 rounded-md px-1.5 text-base leading-none text-stone-400 transition hover:bg-rose-50 hover:text-rose-600"
                      >
                        ×
                      </button>
                    </div>

                    {staffToRemove === entry.profile.id && (
                      <div className="mt-2 rounded-lg bg-rose-50 p-2.5 ring-1 ring-inset ring-rose-200">
                        <p className="text-xs font-bold text-rose-900">
                          Ukloniti {entry.profile.full_name} iz smene?
                        </p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-rose-800">
                          Za ovaj dan mu se ne računa dnevnica.
                        </p>
                        <div className="mt-2 flex justify-end gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setStaffToRemove(null)}
                          >
                            Ne
                          </Button>
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            loading={working}
                            onClick={() => removeFromShift(entry.profile.id)}
                          >
                            Da, ukloni
                          </Button>
                        </div>
                      </div>
                    )}
                    </li>
                  )
                })}
              </ul>
            ) : (
              <span className="text-sm text-stone-400">—</span>
            )
          ) : (
            <div className="mt-1.5 flex flex-wrap gap-2">
              {staffList.length > 0 ? (
                staffList.map((s) => (
                  <Badge key={s.profile.id} className="bg-stone-100 text-stone-700 ring-stone-300">
                    {s.profile.full_name}
                    {midIds.has(s.profile.id) && <MidMark className="ml-1.5" />}
                  </Badge>
                ))
              ) : (
                <span className="text-sm text-stone-400">—</span>
              )}
            </div>
          )}
        </div>

        {/* Da li je radnik štiklirao dnevnu obavezu za ovu smenu */}
        <div className="flex items-center justify-between gap-3 border-t border-stone-200 px-4 py-3">
          <p className="eyebrow">
            Dnevna obaveza
          </p>
          {report.daily_task_done ? (
            <Badge className="bg-emerald-100 text-emerald-800 ring-emerald-600/20">urađena</Badge>
          ) : (
            <Badge className="bg-amber-100 text-amber-800 ring-amber-600/20">
              nije štiklirana
            </Badge>
          )}
        </div>

        {/* Dodatna polja koja je admin postavio (Artikli → Izgled smene). */}
        {Object.keys(report.extras ?? {}).length > 0 && !lockedForWorker && (
          <div className="border-t border-stone-200 px-4 py-3">
            <p className="eyebrow">Dodatno</p>
            <dl className="mt-1.5 space-y-1">
              {Object.entries(report.extras).map(([id, e]) => (
                <div key={id} className="flex items-baseline justify-between gap-3 text-sm">
                  <dt className="text-stone-500">{e.label}</dt>
                  <dd className="text-right font-semibold tabular-nums text-stone-900">
                    {e.type === 'da_ne'
                      ? e.value === true
                        ? 'Da'
                        : 'Ne'
                      : e.type === 'novac'
                        ? formatMoney(Number(String(e.value).replace(',', '.')) || 0, false)
                        : String(e.value)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
        {report.note && !lockedForWorker && (
          <div className="border-t border-stone-200 px-4 py-3">
            <p className="eyebrow">
              Napomena za admina
            </p>
            <p className="mt-1 whitespace-pre-wrap text-sm text-stone-700">{report.note}</p>
          </div>
        )}

        {/* Poruku radnik vidi UVEK — i pošto je popis potvrđen. Zbog nje se
            poruka i piše; sakrivanje iznosa je ne dira. */}
        {(report.admin_note || (isAdmin && !lockedForWorker)) && (
          <div
            className={cx(
              'border-t border-stone-200 px-4 py-3',
              report.admin_note && 'bg-amber-50',
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <p
                className={cx(
                  'text-xs font-semibold uppercase tracking-wide',
                  report.admin_note ? 'text-amber-700' : 'text-stone-500',
                )}
              >
                {report.admin_note
                  ? `Poruka · ${report.noteAuthor?.full_name || 'Admin'}`
                  : 'Poruka radniku'}
              </p>
              {isAdmin && (
                <Button variant="ghost" size="sm" onClick={() => setNoteOpen(true)}>
                  {report.admin_note ? 'Izmeni' : 'Napiši'}
                </Button>
              )}
            </div>

            {report.admin_note ? (
              <>
                <p className="mt-1 whitespace-pre-wrap text-sm text-amber-900">
                  {report.admin_note}
                </p>
                {report.admin_note_at && (
                  <p className="mt-1 text-[11px] text-amber-700/70">
                    {formatDateTime(report.admin_note_at)}
                  </p>
                )}
              </>
            ) : (
              <p className="mt-1 text-sm text-stone-400">
                Radnik će je videti uz ovaj izveštaj.
              </p>
            )}
          </div>
        )}
      </Card>

      {/* Potvrđen popis radnik više ne pregleda — ostaju mu samo datum,
          poruka o iznosima, ko je radio i dnevna obaveza. */}
      {!lockedForWorker && (
        <>
      {/* ---------- Slike ---------- */}
      <Card>
        <CardHeader
          title="Slike izveštaja"
          subtitle={imageUrls.length > 0 ? String(imageUrls.length) : undefined}
        />
        {imageUrls.length === 0 ? (
          <p className="px-4 py-8 text-center text-[13px] text-stone-400">Nema slika.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-4">
            {imageUrls.map((img, index) => (
              <button
                key={img.id}
                type="button"
                onClick={() => setLightbox(img.url)}
                className="group relative aspect-[3/4] overflow-hidden rounded-xl border border-stone-200 bg-stone-50"
              >
                <img
                  src={img.url}
                  alt={`Slika ${index + 1} izveštaja sa kase i aparata za kartice`}
                  loading="lazy"
                  className="h-full w-full object-cover transition group-hover:scale-105"
                />
                <span className="absolute left-2 top-2 rounded-full bg-stone-900/70 px-2 py-0.5 text-[11px] font-bold text-white">
                  Slika {index + 1}
                </span>
                <span className="absolute inset-x-0 bottom-0 bg-stone-900/60 py-1 text-center text-[11px] font-semibold text-white opacity-0 transition group-hover:opacity-100">
                  Uvećaj
                </span>
              </button>
            ))}
          </div>
        )}
      </Card>

      {/* ---------- Popis ---------- */}
      <Card>
        <CardHeader
          title="Popis artikala"
          subtitle={`${itemCounts.sve - itemCounts.nepopisano}/${
            itemCounts.sve
          } · prodato ${formatQty(soldTotal)}`}
          action={
            itemFilter === 'sve' ? (
              <Button
                variant="ghost"
                size="sm"
                className="shrink-0"
                onClick={() =>
                  setOpenCats(
                    openCats.size > 0 ? new Set() : new Set(groupedItems.map(([cat]) => cat)),
                  )
                }
              >
                {openCats.size > 0 ? 'Zatvori sve' : 'Otvori sve'}
              </Button>
            ) : null
          }
        />

        {/* Filter: svi artikli / popisano, a nije prodato.
            „Nije popisano“ se ne nabraja — prodato se upisuje samo za ono što
            je prodavano, pa prazno polje nije greška. */}
        {groupedItems.length > 0 && (
          <div className="flex flex-wrap gap-1.5 border-b border-stone-100 px-4 py-2.5">
            {[
              ['sve', 'Svi artikli'],
              ['nije', 'Nije prodato'],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setItemFilter(key)}
                aria-pressed={itemFilter === key}
                className={cx(
                  'rounded-full px-3 py-1.5 text-xs font-semibold transition',
                  itemFilter === key
                    ? 'bg-brand-600 text-white'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200',
                )}
              >
                {label} <span className="tabular-nums opacity-75">{itemCounts[key]}</span>
              </button>
            ))}
          </div>
        )}

        {groupedItems.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-stone-500">Popis je prazan.</p>
        ) : visibleGroups.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-stone-500">
            Svaki popisan artikal je prodat bar jednom.
          </p>
        ) : (
          <div className="divide-y divide-stone-100">
            {mismatches.length > 0 && manjakForMe && (
              <div className="bg-rose-50 px-4 py-3">
                <p className="text-xs font-bold uppercase tracking-wide text-rose-700">Manjak</p>
                <ul className="mt-2 space-y-2.5 text-sm text-rose-900">
                  {mismatches.map((i) => {
                    const next = nextStart.get(i.item_name)
                    const gap = shortageOf(i)
                    return (
                      <li key={i.key} className="rounded-xl bg-white/70 px-3 py-2 ring-1 ring-inset ring-rose-200">
                        <div className="flex items-baseline justify-between gap-3">
                          <b className="min-w-0 truncate">{i.item_name}</b>
                          {gap && (
                            <span className="shrink-0 text-sm font-extrabold tabular-nums text-rose-700">
                              {gap.label}{gap.amount ? ` ${formatQty(gap.amount)}` : ''}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[12px] text-rose-800">
                          krajnje {formatQty(i.qty_end)}
                          {i.check_qty !== null && i.check_qty !== undefined
                            ? ` · tačno ${formatQty(i.check_qty)}`
                            : ''}
                          {next && (
                            <>
                              {' · '}
                              početno sledeće smene ({SHIFT_SHORT[next.next_shift] ?? next.next_shift}{' '}
                              {formatDate(next.next_date)}) <b>{formatQty(next.next_start)}</b>
                            </>
                          )}
                        </p>
                      </li>
                    )
                  })}
                </ul>
                {isAdmin && (
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <p className="min-w-0 text-[12px] text-rose-800">
                      {sentTo('manjak').length > 0
                        ? `Poslato: ${sentTo('manjak').join(', ')}`
                        : 'Radnici ga još ne vide.'}
                    </p>
                    <Button size="sm" variant="danger" className="shrink-0" onClick={() => openSend('manjak')}>
                      {sentTo('manjak').length > 0 ? 'Izmeni' : 'Pošalji manjak'}
                    </Button>
                  </div>
                )}
              </div>
            )}
            {visibleGroups.map(([category, catItems]) => {
              // U filtriranom prikazu kategorije su odmah otvorene — da se vidi šta je izdvojeno.
              const open = itemFilter !== 'sve' || openCats.has(category)
              const catSold = catItems.reduce((s, i) => s + Number(i.qty_sold ?? 0), 0)

              return (
                <div key={category}>
                  <CategoryToggle
                    title={category}
                    open={open}
                    onToggle={() => toggleCat(category)}
                    right={
                      itemFilter === 'sve' ? (
                        <span className="flex shrink-0 items-center gap-2">
                          <span className="text-xs font-semibold tabular-nums text-stone-500">
                            prodato {formatQty(catSold)}
                          </span>
                        </span>
                      ) : (
                        <span className="shrink-0 text-xs font-semibold tabular-nums text-stone-500">
                          {countLabel(catItems.length, 'artikal')}
                        </span>
                      )
                    }
                  />

                  {open && (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[560px] border-collapse text-sm">
                        <thead>
                          <tr className="border-b border-stone-100 text-[10px] font-bold uppercase tracking-wide text-stone-400">
                            <th className="px-4 py-2 text-left">Artikal</th>
                            <th className="px-2 py-2 text-right">Početno</th>
                            <th className="px-2 py-2 text-right">Dodato</th>
                            <th className="px-2 py-2 text-right">Novo</th>
                            <th className="px-2 py-2 text-right">Prodato</th>
                            <th className="px-2 py-2 text-right">Krajnje</th>
                            <th className="px-4 py-2 text-right">Provera</th>
                          </tr>
                        </thead>
                        <tbody>
                          {catItems.map((item) => (
                            <tr
                              key={item.key}
                              className={cx(
                                'border-t border-stone-100',
                                item.missing && 'bg-amber-50/60',
                              )}
                            >
                              <td className="px-4 py-2">
                                <span
                                  className={cx(
                                    'font-medium',
                                    item.missing ? 'text-stone-500' : 'text-stone-800',
                                  )}
                                >
                                  {item.item_name}
                                </span>
                                <span className="ml-1.5 text-xs text-stone-400">{item.unit}</span>
                              </td>
                              <td className="px-2 py-2 text-right tabular-nums text-stone-500">
                                {item.count_mode === 'prodato' ? '—' : formatQty(item.qty_start)}
                              </td>
                              {/* Brojač se ne dopunjava — „dodato“ i „novo
                                  stanje“ kod njega nemaju smisla. */}
                              <td className="px-2 py-2 text-right tabular-nums text-stone-500">
                                {item.is_counter || item.count_mode === 'prodato' ? '—' : formatQty(item.qty_added)}
                              </td>
                              <td className="px-2 py-2 text-right tabular-nums text-stone-500">
                                {item.is_counter || item.count_mode === 'prodato' ? '—' : formatQty(item.qty_new)}
                              </td>
                              <td
                                className={cx(
                                  'px-2 py-2 text-right font-extrabold tabular-nums',
                                  Number(item.qty_sold) < 0
                                    ? 'text-rose-600'
                                    : isUnsold(item)
                                      ? 'text-stone-300' // popisano, a nije prodato
                                      : 'text-stone-900',
                                )}
                              >
                                {formatQty(item.qty_sold)}
                              </td>
                              <td className="px-2 py-2 text-right font-semibold tabular-nums text-stone-700">
                                {item.count_mode === 'prodato' ? '—' : formatQty(item.qty_end)}
                              </td>
                              <td className="px-4 py-2">
                                {item.id && isAdmin ? (
                                  <div className="flex items-center justify-end gap-1">
                                    {item.check_status === 'fali' && (
                                      <input
                                        key={`${item.key}-${item.check_qty}`}
                                        type="number"
                                        inputMode="decimal"
                                        step="0.01"
                                        min="0"
                                        placeholder="tačno"
                                        aria-label={`${item.item_name} — tačno stanje`}
                                        defaultValue={item.check_qty ?? ''}
                                        onBlur={(e) =>
                                          setCheck(
                                            item,
                                            'fali',
                                            e.target.value === '' ? null : Number(e.target.value),
                                          )
                                        }
                                        className="w-[72px] rounded-lg border border-rose-300 bg-white px-1.5 py-1 text-center text-sm font-bold tabular-nums outline-none focus:ring-2 focus:ring-rose-500/30"
                                      />
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCheck(item, item.check_status === 'ok' ? null : 'ok')
                                      }
                                      aria-pressed={item.check_status === 'ok'}
                                      aria-label={`${item.item_name} — stanje tačno`}
                                      className={cx(
                                        'h-7 w-7 rounded-lg text-sm font-bold transition',
                                        item.check_status === 'ok'
                                          ? 'bg-emerald-600 text-white'
                                          : 'bg-stone-100 text-stone-400 hover:bg-emerald-50 hover:text-emerald-700',
                                      )}
                                    >
                                      ✓
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCheck(
                                          item,
                                          item.check_status === 'fali' ? null : 'fali',
                                          item.check_qty ?? null,
                                        )
                                      }
                                      aria-pressed={item.check_status === 'fali'}
                                      aria-label={`${item.item_name} — stanje se ne poklapa`}
                                      className={cx(
                                        'h-7 rounded-lg px-2 text-xs font-bold transition',
                                        item.check_status === 'fali'
                                          ? 'bg-rose-600 text-white'
                                          : 'bg-stone-100 text-stone-500 hover:bg-rose-50 hover:text-rose-700',
                                      )}
                                    >
                                      Manjak
                                    </button>
                                  </div>
                                ) : (
                                  <div className="text-right text-xs font-bold">
                                    {item.check_status === 'ok' && (
                                      <span className="text-emerald-700">✓</span>
                                    )}
                                    {item.check_status === 'fali' && manjakForMe && (
                                      <span className="text-rose-600">
                                        {shortageOf(item)
                                          ? `${shortageOf(item).label} ${formatQty(shortageOf(item).amount)}`
                                          : 'manjak'}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )
            })}

            {/* Dodatni obračun: količina iz naziva × prodato (npr. 0,35 × 2 = 0,7 l). */}
            {itemFilter === 'sve' && volumeRows.length > 0 && (
              <div className="border-t border-stone-100 px-4 py-3">
                <div className="mb-2 flex items-center justify-between">
                  <p className="eyebrow">Prodato u litrima</p>
                  <p className="text-sm font-extrabold tabular-nums text-stone-900">
                    {formatQty(Math.round(volumeTotal * 100) / 100)} l
                  </p>
                </div>
                <div className="space-y-1">
                  {volumeRows.map((r) => (
                    <div key={r.name} className="flex items-center justify-between gap-3 text-[13px]">
                      <span className="min-w-0 truncate text-stone-600">{r.name}</span>
                      <span className="shrink-0 tabular-nums text-stone-500">
                        {formatQty(r.sold)} × {formatQty(r.size)} ={' '}
                        <b className="text-stone-800">{formatQty(r.total)} l</b>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Card>
        </>
      )}

      {/* ---------- Radnje admina ----------
          Traka stoji tačno iznad donje navigacije. Na iPhone-u je navigacija
          viša za prostor iznad crte za gašenje aplikacije — bez
          `safe-area-inset-bottom` traka bi upala pod nju. Na računaru nema
          navigacije, pa ide na dno, sa malo vazduha ispod dugmadi. */}
      {isAdmin && (
        <div className="fixed inset-x-0 bottom-[var(--bar-bottom,calc(57px+env(safe-area-inset-bottom,0px)))] z-20 border-t border-stone-200 bg-white/95 px-4 py-2 pb-[calc(0.5rem+var(--bar-pad,0px))] backdrop-blur lg:bottom-0 lg:py-3 lg:pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]">
          <div className="relative mx-auto flex max-w-6xl items-center gap-2">
            {report.status !== 'potvrdjen' ? (
              <Button
                variant="success"
                loading={working}
                onClick={() => changeStatus('potvrdjen')}
                className="flex-1 sm:flex-none"
              >
                ✅ Potvrdi popis
              </Button>
            ) : (
              <Button
                variant="secondary"
                loading={working}
                onClick={() => changeStatus('poslat')}
                className="flex-1 sm:flex-none"
              >
                Poništi potvrdu
              </Button>
            )}

            {/* Admin menja popis sam, bez vraćanja radniku. Ne ulazi u smenu,
                pa mu se ne računa dnevnica. */}
            <Button
              variant="secondary"
              onClick={() => navigate(`/novi-popis?izvestaj=${report.id}`)}
              disabled={working}
            >
              ✏️ Uredi
            </Button>

            <Button
              variant="secondary"
              aria-label="Više opcija"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((v) => !v)}
              disabled={working}
            >
              •••
            </Button>

            {moreOpen && (
              <>
                <button
                  type="button"
                  aria-label="Zatvori"
                  className="fixed inset-0 z-10 cursor-default"
                  onClick={() => setMoreOpen(false)}
                />
                <div className="absolute bottom-full right-0 z-20 mb-2 w-56 overflow-hidden rounded-2xl bg-white py-1 shadow-lg ring-1 ring-stone-200">
                  <button
                    type="button"
                    className="block w-full px-4 py-3 text-left text-sm font-semibold text-stone-800 hover:bg-stone-50"
                    onClick={() => { setMoreOpen(false); setCompareOpen(true) }}
                  >
                    ⇄ Uporedi smene
                  </button>
                  <button
                    type="button"
                    className="block w-full px-4 py-3 text-left text-sm font-semibold text-stone-800 hover:bg-stone-50"
                    onClick={() => { setMoreOpen(false); openSend('vracen') }}
                  >
                    ↩︎ Vrati na ispravku
                  </button>
                  {/* Manjak je uvek u meniju; bez označenih artikala samo kaže šta da uradiš. */}
                  <button
                    type="button"
                    className="block w-full px-4 py-3 text-left text-sm font-semibold text-stone-800 hover:bg-stone-50"
                    onClick={() => {
                      setMoreOpen(false)
                      if (mismatches.length === 0) {
                        toast.info('Prvo u popisu označi artikle koji fale — dugme „Manjak“ u koloni Provera.', 6000)
                        return
                      }
                      openSend('manjak')
                    }}
                  >
                    ⚠︎ Manjak
                  </button>
                  <button
                    type="button"
                    className="block w-full border-t border-stone-100 px-4 py-3 text-left text-sm font-semibold text-rose-600 hover:bg-rose-50"
                    onClick={() => { setMoreOpen(false); setDeleteOpen(true) }}
                  >
                    Obriši
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {!isAdmin &&
        report.status === 'vracen' &&
        fixForMe &&
        (isOwner || staffList.some((s) => s.profile.id === profile?.id)) && (
        <div className="rounded-2xl bg-rose-50 p-4 text-sm text-rose-800 ring-1 ring-inset ring-rose-200">
          <p>Admin je vratio ovaj popis na ispravku. Ispravi ga, dodaj sliku ako treba i pošalji ponovo.</p>
          <Button
            className="mt-3 w-full"
            onClick={() => navigate(`/novi-popis?izvestaj=${report.id}`)}
          >
            Ispravi popis
          </Button>
        </div>
      )}

      {/* ---------- Poređenje sa drugom smenom ---------- */}
      {compareOpen && <CompareShifts report={report} onClose={() => setCompareOpen(false)} />}

      {/* ---------- Modali ---------- */}
      <ReportPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title={`Preuzmi popis — ${formatDate(report.report_date)}`}
        options={[
          { key: 'obracun', label: lockedForWorker ? 'Podaci o smeni' : 'Obračun smene' },
          { key: 'popis', label: 'Popis artikala' },
          { key: 'napomene', label: 'Napomene' },
        ]}
        onConfirm={printReport}
      />

      <Modal
        open={staffOpen}
        onClose={() => !working && setStaffOpen(false)}
        title="Ko je radio u ovoj smeni"
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => setStaffOpen(false)}>
              Otkaži
            </Button>
            <Button className="flex-1" loading={working} onClick={saveStaff}>
              Sačuvaj
            </Button>
          </div>
        }
      >
        <p className="mb-3 text-sm text-stone-600">
          Označeni dobijaju dnevnicu.
        </p>
        <div className="space-y-1">
          {allWorkers.map((w) => {
            const on = staffDraft.includes(w.id)
            const mid = midDraft.has(w.id)
            return (
              <div
                key={w.id}
                className={cx(
                  'flex items-center gap-2 rounded-xl border px-3 py-2 transition',
                  on ? 'border-brand-500 bg-brand-50' : 'border-stone-200 bg-white hover:bg-stone-50',
                )}
              >
                <button
                  type="button"
                  onClick={() => {
                    setStaffDraft((prev) => (on ? prev.filter((x) => x !== w.id) : [...prev, w.id]))
                    // Ko se skine iz smene, skida se i iz međusmene.
                    if (on) {
                      setMidDraft((prev) => {
                        const next = new Set(prev)
                        next.delete(w.id)
                        return next
                      })
                    }
                  }}
                  aria-pressed={on}
                  className="flex min-w-0 flex-1 items-center gap-3 py-0.5 text-left"
                >
                  <span
                    className={cx(
                      'flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold',
                      on ? 'bg-brand-600 text-white' : 'bg-stone-100 text-stone-400',
                    )}
                  >
                    {on ? '✓' : ''}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-stone-800">
                    {w.full_name}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-stone-500">
                    {formatMoney(w.daily_wage, false)}
                  </span>
                </button>

                {/* Ko je radio međusmenu: radi i prvu i drugu, a dnevnica je jedna. */}
                {on && report.shift !== 'medjusmena' && (
                  <button
                    type="button"
                    onClick={() =>
                      setMidDraft((prev) => {
                        const next = new Set(prev)
                        if (next.has(w.id)) next.delete(w.id)
                        else next.add(w.id)
                        return next
                      })
                    }
                    aria-pressed={mid}
                    className={cx(
                      'shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset transition',
                      mid
                        ? 'bg-brand-600 text-white ring-brand-600'
                        : 'bg-white text-stone-500 ring-stone-300 hover:bg-stone-50',
                    )}
                  >
                    Međusmena
                  </button>
                )}
              </div>            )
          })}
          {allWorkers.length === 0 && (
            <p className="py-6 text-center text-sm text-stone-500">Učitavanje…</p>
          )}
        </div>
      </Modal>

      {/* ================================================================ */}
      {/*  Modal: umanjena dnevnica za ovaj dan                            */}
      {/* ================================================================ */}
      <Modal
        open={!!wageEdit}
        onClose={() => !working && setWageEdit(null)}
        title={`Dnevnica — ${wageEdit?.name ?? ''}`}
        size="sm"
        footer={
          <div className="flex gap-2">
            <Button
              variant="secondary"
              className="flex-1"
              disabled={working}
              onClick={() => saveWage(null)}
            >
              Puna dnevnica
            </Button>
            <Button
              className="flex-1"
              loading={working}
              disabled={wageEdit?.value === ''}
              onClick={() => saveWage(parseNumber(wageEdit.value))}
            >
              Sačuvaj
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-stone-100 px-4 py-2.5">
            <p className="eyebrow">Redovna dnevnica</p>
            <p className="text-sm font-bold tabular-nums text-stone-900">
              {formatMoney(wageEdit?.full ?? 0, false)}
            </p>
          </div>

          <Field label="Za ovaj dan">
            <MoneyInput
              value={wageEdit?.value ?? ''}
              onChange={(v) => setWageEdit((w) => ({ ...w, value: v }))}
            />
          </Field>

          <p className="hint">Važi samo za {formatDate(report.report_date)}.</p>
        </div>
      </Modal>

      {/* Poruka radniku — nezavisno od vraćanja na ispravku */}
      <Modal
        open={noteOpen}
        onClose={() => !working && setNoteOpen(false)}
        title={report.admin_note ? 'Izmeni poruku' : 'Poruka radniku'}
        footer={
          <div className="flex gap-2">
            <Button
              variant="secondary"
              className="flex-1"
              disabled={working}
              onClick={() => {
                setAdminNote(report.admin_note ?? '')
                setNoteOpen(false)
              }}
            >
              Otkaži
            </Button>
            <Button className="flex-1" loading={working} onClick={saveAdminNote}>
              Sačuvaj
            </Button>
          </div>
        }
      >
        <Field
          label="Šta želiš da mu poručiš?"
          hint="Prazno polje briše poruku."
        >
          <Textarea
            rows={4}
            placeholder="npr. Odlično odrađeno. Sledeći put upiši i stanje za vino."
            value={adminNote}
            onChange={(e) => setAdminNote(e.target.value)}
          />
        </Field>
      </Modal>

      <Modal
        open={returnOpen}
        onClose={() => setReturnOpen(false)}
        title="Vrati popis na ispravku"
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => setReturnOpen(false)}>
              Otkaži
            </Button>
            <Button
              variant="danger"
              className="flex-1"
              loading={working}
              onClick={sendBack}
            >
              Pošalji na ispravku
            </Button>
          </div>
        }
      >
        <Field label="Šta treba ispraviti?">
          <Textarea
            rows={4}
            placeholder="npr. Fali stanje za točeno pivo i slika izveštaja je mutna."
            value={adminNote}
            onChange={(e) => setAdminNote(e.target.value)}
          />
        </Field>
        <p className="mb-1.5 mt-4 text-[13px] font-semibold text-stone-700">Kome se šalje?</p>
        <StaffPick list={staffList} picked={sendPicked} onToggle={toggleSend} midIds={midIds} />
      </Modal>

      <Modal
        open={manjakOpen}
        onClose={() => !working && setManjakOpen(false)}
        title="Pošalji manjak"
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" disabled={working} onClick={() => setManjakOpen(false)}>
              Otkaži
            </Button>
            <Button variant="danger" className="flex-1" loading={working} onClick={sendManjak}>
              Pošalji
            </Button>
          </div>
        }
      >
        <p className="mb-2 text-[13px] text-stone-500">
          Izabrani radnici vide šta fali.
        </p>
        <StaffPick list={staffList} picked={sendPicked} onToggle={toggleSend} midIds={midIds} />
      </Modal>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Obriši izveštaj"
        size="sm"
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => setDeleteOpen(false)}>
              Otkaži
            </Button>
            <Button variant="danger" className="flex-1" loading={working} onClick={handleDelete}>
              Obriši
            </Button>
          </div>
        }
      >
        <p className="text-sm text-stone-600">
          Sa njim nestaje i njegov <strong>pazar</strong> — iz Pregleda, iz Uplata i iz dnevnica.
        </p>
        <p className="mt-2 text-[13px] text-stone-400">
          Čuva se još <strong>12 sati</strong> — do tada ga vraćaš u{' '}
          <strong>Pregled → Obrisani popisi</strong>. Posle toga se briše trajno, zajedno sa
          slikama.
        </p>
      </Modal>

      {/* ---------- Uvećana slika ---------- */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/90 p-4"
          onClick={() => setLightbox(null)}
        >
          <img
            src={lightbox}
            alt="Slika izveštaja sa kase i aparata za kartice"
            className="max-h-full max-w-full rounded-lg object-contain"
          />
        </div>
      )}
    </div>
  )
}
