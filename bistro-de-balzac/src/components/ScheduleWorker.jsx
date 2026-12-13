import { useCallback, useEffect, useMemo, useState } from 'react'

import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import {
  DAY_NAMES,
  SHIFT_INFO,
  timeOf,
  addSignup,
  deadlineLabel,
  loadMyChangeRequest,
  loadPeople,
  loadSignups,
  loadSlots,
  loadWeek,
  removeSignup,
  saveSignupNote,
  sendChangeRequest,
  shiftsOf,
  shortDate,
  signupsOpen,
  weekDays,
} from '../lib/schedule'
import { cx, errorMessage } from '../lib/utils'
import { Button, Card, CardHeader } from './ui'
import ScheduleImage from './ScheduleImage'
import { downloadScheduleImage } from '../lib/scheduleImage'

/**
 * Raspored — radnik: prijavljuje se za smene do roka, ostavlja napomenu i
 * (kad admin objavi) vidi raspored.
 */
export default function ScheduleWorker({ weekStart }) {
  const { profile } = useAuth()
  const toast = useToast()

  const [loading, setLoading] = useState(true)
  const [week, setWeek] = useState(null)
  const [signups, setSignups] = useState([])
  const [slots, setSlots] = useState([])
  const [names, setNames] = useState(new Map())
  const [note, setNote] = useState('') // jedna napomena za celu nedelju
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  // Posle roka: zahtev za izmenu koji odobrava admin.
  const [req, setReq] = useState(null) // poslednji zahtev ove nedelje
  const [reqMode, setReqMode] = useState(false)
  const [draft, setDraft] = useState(() => new Set()) // "dan|smena"
  const [reqNote, setReqNote] = useState('')
  const [reqBusy, setReqBusy] = useState(false)
  const [busy, setBusy] = useState(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const w = await loadWeek(weekStart)
      setWeek(w)
      if (w) {
        const [mine, placed, people, lastReq] = await Promise.all([
          loadSignups(w.id),
          w.published ? loadSlots(w.id) : Promise.resolve([]),
          loadPeople().catch(() => []),
          loadMyChangeRequest(w.id, profile.id).catch(() => null),
        ])
        setReq(lastReq)
        setReqMode(false)
        setSignups(mine)
        setSlots(placed)
        setNames(new Map(people.map((p) => [p.id, p.full_name])))
        setNote(mine.find((s) => s.note)?.note ?? '')
        // Ko već ima izabrane smene, prijava važi kao predata dok ne zatraži izmenu.
        setSubmitted(mine.length > 0)
      } else {
        setSignups([])
        setSlots([])
      }
    } catch (err) {
      console.error(err)
      toast.error(errorMessage(err, 'Ne mogu da učitam raspored. Da li je puštena skripta -25?'))
      setWeek(null)
    }
    setLoading(false)
  }, [weekStart, toast])

  useEffect(() => {
    load()
  }, [load])

  const open = signupsOpen(week)
  // Kratki nazivi na dugmadima: Prva, Među, Druga.
  const shiftName = (shift) => (shift === 'medjusmena' ? 'Među' : SHIFT_INFO[shift].short)
  const days = useMemo(() => weekDays(weekStart), [weekStart])
  const mineAt = (day, shift) => signups.find((s) => s.day === day && s.shift === shift)

  async function toggle(day, shift) {
    if (!week || !open || submitted) return
    const key = `${day}|${shift}`
    setBusy(key)
    try {
      const existing = mineAt(day, shift)
      if (existing) {
        await removeSignup(existing.id)
        setSignups((prev) => prev.filter((s) => s.id !== existing.id))
      } else {
        const row = await addSignup(week.id, profile.id, day, shift)
        setSignups((prev) => [...prev, row])
        setSubmitted(false)
      }
    } catch (err) {
      console.error(err)
      toast.error(errorMessage(err, 'Nije sačuvano — rok za prijavu je možda istekao.'))
      load()
    }
    setBusy(null)
  }

  /** Klik na dan: označi sve smene tog dana, a ako su već sve označene — skini ih. */
  async function toggleDay(day) {
    if (!week || !open || submitted) return
    const list = shiftsOf(week)
    const rows = list.map((sh) => mineAt(day, sh))
    setBusy(`${day}|*`)
    try {
      if (rows.every(Boolean)) {
        await Promise.all(rows.map((r) => removeSignup(r.id)))
        const gone = new Set(rows.map((r) => r.id))
        setSignups((prev) => prev.filter((s) => !gone.has(s.id)))
      } else {
        const missing = list.filter((sh) => !mineAt(day, sh))
        const added = await Promise.all(missing.map((sh) => addSignup(week.id, profile.id, day, sh)))
        setSignups((prev) => [...prev, ...added])
        setSubmitted(false)
      }
    } catch (err) {
      console.error(err)
      toast.error(errorMessage(err, 'Nije sačuvano — rok za prijavu je možda istekao.'))
      load()
    }
    setBusy(null)
  }

  /* ---------- Posle roka: zahtev za izmenu ---------- */
  const pending = !open && req?.status === 'ceka'
  const requesting = !open && reqMode && !pending
  const keyOf = (day, shift) => `${day}|${shift}`
  const pendingHas = (day, shift) => (req?.items ?? []).some((it) => it.day === day && it.shift === shift)

  function startRequest() {
    setDraft(new Set(signups.map((s) => keyOf(s.day, s.shift))))
    setReqNote(note)
    setReqMode(true)
  }

  function toggleDraft(day, shift) {
    setDraft((prev) => {
      const next = new Set(prev)
      const k = keyOf(day, shift)
      if (next.has(k)) next.delete(k)
      else next.add(k)
      return next
    })
  }

  function toggleDraftDay(day) {
    const list = shiftsOf(week)
    setDraft((prev) => {
      const next = new Set(prev)
      const all = list.every((sh) => next.has(keyOf(day, sh)))
      for (const sh of list) {
        if (all) next.delete(keyOf(day, sh))
        else next.add(keyOf(day, sh))
      }
      return next
    })
  }

  async function sendRequest() {
    setReqBusy(true)
    try {
      const items = [...draft].map((k) => {
        const [day, shift] = k.split('|')
        return { day, shift }
      })
      const row = await sendChangeRequest(week.id, profile.id, items, reqNote)
      setReq(row)
      setReqMode(false)
      toast.success('Zahtev je poslat adminu.')
    } catch (err) {
      toast.error(errorMessage(err, 'Zahtev nije poslat. Da li je puštena skripta -31?'))
    }
    setReqBusy(false)
  }

  /** Predaja: napomena se upisuje uz sve izabrane smene. */
  async function submit() {
    if (signups.length === 0) return
    setSubmitting(true)
    try {
      const text = note.trim()
      await Promise.all(signups.map((row) => saveSignupNote(row.id, text)))
      setSignups((prev) => prev.map((s) => ({ ...s, note: text || null })))
      setSubmitted(true)
      toast.success('Prijava je predata.')
    } catch (err) {
      toast.error(errorMessage(err, 'Nije predato — rok za prijavu je možda istekao.'))
    }
    setSubmitting(false)
  }
  if (loading) return <p className="py-8 text-center text-sm text-stone-400">Učitavam…</p>

  if (!week) {
    return (
      <Card>
        <div className="p-6 text-center">
          <p className="text-base font-bold text-stone-900">Raspored za ovu nedelju još nije otvoren</p>
          <p className="mt-1 text-[13px] text-stone-400">Prijave će se pojaviti čim ih admin otvori.</p>
        </div>
      </Card>
    )
  }

  const shifts = shiftsOf(week)

  return (
    <div className="space-y-4">
      {/* Objavljen raspored: samo slika. */}
      {week.published && (
        <Card>
          <CardHeader title="Raspored" subtitle="Tvoje smene su označene" />
          <div className="p-3">
            <ScheduleImage
              week={week}
              slots={slots}
              names={names}
              meId={profile?.id}
              downloading={saving}
              onDownload={async () => {
                setSaving(true)
                try {
                  await downloadScheduleImage({ week, slots, names, meId: profile?.id })
                } catch (err) {
                  toast.error(errorMessage(err, 'Slika nije napravljena.'))
                }
                setSaving(false)
              }}
            />          </div>
        </Card>
      )}

      {/* Dok raspored nije objavljen: rok i prijave. */}
      {!week.published && (
      <>
      <div
        className={cx(
          'flex items-center justify-between gap-3 rounded-2xl px-4 py-3',
          open ? 'bg-brand-50 ring-1 ring-inset ring-brand-600/20' : 'bg-stone-200/60',
        )}
      >
        <div>
          <p className="eyebrow">{open ? 'Prijava je otvorena' : 'Prijava je zatvorena'}</p>
          <p className="text-sm font-bold text-stone-900">Rok: {deadlineLabel(week.signup_deadline)}</p>
        </div>
        <span className="text-xl" aria-hidden="true">
          {open ? '📝' : '🔒'}
        </span>
      </div>
      {/* Moje prijave */}
      <Card>
        <CardHeader title="Prijave" />
        <ul className="divide-y divide-stone-100">
          {days.map((day, i) => (
            <li key={day} className="px-4 py-3">
              {/* Klik na dan označava sve smene tog dana (ili ih sve skida). */}
              <button
                type="button"
                onClick={() => (requesting ? toggleDraftDay(day) : toggleDay(day))}
                disabled={!requesting && (!open || submitted || busy === `${day}|*`)}
                aria-label={`${DAY_NAMES[i]}: označi sve smene`}
                className="flex w-full items-center justify-between gap-2 rounded-lg text-left disabled:cursor-default"
              >
                <span className="text-sm font-extrabold capitalize text-stone-900">
                  {DAY_NAMES[i]} <span className="font-medium text-stone-400">{shortDate(day)}</span>
                </span>
                {(open || requesting) && (
                  <span className="shrink-0 rounded-full bg-stone-100 px-2.5 py-1 text-[11px] font-bold text-stone-500">
                    {shiftsOf(week).every((sh) => (requesting ? draft.has(keyOf(day, sh)) : mineAt(day, sh))) ? 'Poništi sve' : 'Sve smene'}
                  </span>
                )}
              </button>

              {/* Svaka smena je svoja kolona: dugme, a ispod njega njena napomena. */}
              <div className="mt-2 grid items-start gap-1.5" style={{ gridTemplateColumns: `repeat(${shifts.length}, minmax(0, 1fr))` }}>
                {shifts.map((shift) => {
                  const on = requesting
                    ? draft.has(keyOf(day, shift))
                    : pending
                      ? pendingHas(day, shift)
                      : !!mineAt(day, shift)
                  return (
                    <div key={shift} className="flex flex-col gap-1.5">
                      <button
                        type="button"
                        onClick={() => (requesting ? toggleDraft(day, shift) : toggle(day, shift))}
                        disabled={!requesting && (!open || submitted || busy === `${day}|${shift}`)}
                        aria-pressed={on}
                        className={cx(
                          'flex min-h-[62px] flex-col items-center justify-center rounded-2xl px-2 py-2 text-center transition',
                          on
                            ? 'bg-brand-600 text-white'
                            : 'bg-stone-100 text-stone-600 hover:bg-stone-200/70 disabled:hover:bg-stone-100',
                          !open && !on && !requesting && 'opacity-50',
                        )}
                      >
                        <span className="block text-[15px] font-bold leading-tight">
                          {on ? '✓ ' : ''}
                          {shiftName(shift)}
                        </span>
                        <span className={cx('mt-0.5 block text-[11px] leading-tight', on ? 'text-white/80' : 'text-stone-400')}>
                          {timeOf(week, shift, day)}
                        </span>
                      </button>

                    </div>
                  )
                })}
              </div>            </li>
          ))}
        </ul>

        {/* Napomena i predaja — jednom, na dnu. */}
        {open && (
          <div className="space-y-3 border-t border-stone-100 p-4">
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={160}
              placeholder="Napomena (nije obavezno)"
              aria-label="Napomena"
              disabled={submitted}
              className="field w-full"
            />
            <Button
              type="button"
              size="lg"
              className="w-full"
              loading={submitting}
              disabled={signups.length === 0 || submitted}
              onClick={submit}
            >
              {submitted ? '✓ Predato' : 'Predaj'}
            </Button>
            {submitted && (
              <Button type="button" variant="secondary" className="w-full" onClick={() => setSubmitted(false)}>
                Zatraži izmenu
              </Button>
            )}
          </div>
        )}

        {/* Posle roka: izmena ide preko zahteva koji odobrava admin. */}
        {!open && (
          <div className="space-y-3 border-t border-stone-100 p-4">
            {pending ? (
              <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
                Zahtev čeka potvrdu admina.
              </p>
            ) : requesting ? (
              <>
                <input
                  value={reqNote}
                  onChange={(e) => setReqNote(e.target.value)}
                  maxLength={160}
                  placeholder="Napomena (nije obavezno)"
                  aria-label="Napomena"
                  className="field w-full"
                />
                <Button type="button" size="lg" className="w-full" loading={reqBusy} onClick={sendRequest}>
                  Pošalji zahtev
                </Button>
                <Button type="button" variant="secondary" className="w-full" onClick={() => setReqMode(false)}>
                  Odustani
                </Button>
              </>
            ) : (
              <>
                {req?.status === 'odobren' && (
                  <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
                    Izmena je odobrena.
                  </p>
                )}
                {req?.status === 'odbijen' && (
                  <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
                    Izmena nije odobrena.
                  </p>
                )}
                <Button type="button" variant="secondary" className="w-full" onClick={startRequest}>
                  Zatraži izmenu
                </Button>
              </>
            )}
          </div>
        )}
      </Card>
      </>
      )}
    </div>
  )
}
