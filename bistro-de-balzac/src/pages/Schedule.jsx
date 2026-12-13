import { useRef, useState } from 'react'

import { useAuth } from '../context/AuthContext'
import PastSchedules from '../components/PastSchedules'
import ScheduleAdmin from '../components/ScheduleAdmin'
import ScheduleWorker from '../components/ScheduleWorker'
import { usePersistentState } from '../lib/persist'
import { addDays, mondayOf, weekLabel } from '../lib/schedule'
import { todayISO } from '../lib/utils'

/** „Ova nedelja“, „Sledeća nedelja“… prema tome koliko je nedelja od današnje. */
function weekTitle(start, thisWeek) {
  const diff = Math.round((new Date(`${start}T12:00:00`) - new Date(`${thisWeek}T12:00:00`)) / (7 * 86400000))
  if (diff === 0) return 'Ova nedelja'
  if (diff === 1) return 'Sledeća nedelja'
  if (diff === -1) return 'Prošla nedelja'
  return diff > 0 ? `Za ${diff} ned.` : `Pre ${-diff} ned.`
}

/**
 * Raspored smena. Radnik se prijavljuje do roka i vidi objavljen raspored,
 * a admin otvara nedelju, slaže raspored i objavljuje ga.
 *
 * Nedelja se bira dodirom na jedno od dva dugmeta ili PREVLAČENJEM preko njih:
 * ulevo → sledeća, udesno → prethodna. Radnik može samo ovu i sledeću,
 * admin bilo koju.
 */
export default function Schedule() {
  const { isAdmin } = useAuth()
  const [weekStart, setWeekStart] = usePersistentState('schedule.week', () => mondayOf(todayISO()))

  const thisWeek = mondayOf(todayISO())
  const nextWeek = addDays(thisWeek, 7)

  // Dva dugmeta: ova + sledeća; kad admin ode dalje, dugmad idu s njim.
  const base = !isAdmin || weekStart === thisWeek || weekStart === nextWeek ? thisWeek : weekStart
  const tabs = [base, addDays(base, 7)]

  // Tamna pločica klizi između dva dugmeta i prati prst dok prevlačiš;
  // kad pustiš, sleti na bližu nedelju. Prevlačenje preko ivice lista nedelje.
  const trackRef = useRef(null)
  const [dx, setDx] = useState(0)
  const [dragging, setDragging] = useState(false)
  const startX = useRef(null)
  const moved = useRef(false)
  const activeIdx = Math.max(0, tabs.indexOf(weekStart))

  function go(delta) {
    setWeekStart((w) => {
      const next = addDays(w, delta * 7)
      if (isAdmin) return next
      return next < thisWeek ? thisWeek : next > nextWeek ? nextWeek : next
    })
  }

  const half = () => (trackRef.current?.getBoundingClientRect().width ?? 0) / 2

  function down(e) {
    startX.current = e.clientX
    moved.current = false
  }
  function move(e) {
    if (startX.current === null) return
    const d = e.clientX - startX.current
    if (!moved.current && Math.abs(d) > 6) {
      moved.current = true
      setDragging(true)
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        /* nije bitno */
      }
    }
    if (moved.current) setDx(d)
  }
  function end(e) {
    if (startX.current === null) return
    const d = e.clientX - startX.current
    startX.current = null
    setDragging(false)
    setDx(0)
    if (!moved.current) return
    const w = half()
    const pos = activeIdx * w + d // gde je pločica kad se pusti
    if (pos < -50 || pos > w + 50) {
      // Preko ivice — pređi na susednu nedelju (admin može dalje).
      go(pos < 0 ? -1 : 1)
    } else {
      const idx = pos > w / 2 ? 1 : 0
      setWeekStart(tabs[idx])
    }
  }

  // Položaj pločice: prati prst, ali ostaje unutar trake.
  const w = half()
  const clampedDx = Math.max(-activeIdx * w, Math.min((1 - activeIdx) * w, dx))
  const visualIdx = w > 0 ? (activeIdx * w + clampedDx > w / 2 ? 1 : 0) : activeIdx

  return (
    <div className="space-y-4">
      {/* Izbor nedelje: dodir ili prevlačenje */}
      <div
        ref={trackRef}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        style={{ touchAction: 'pan-y' }}
        className="relative grid select-none grid-cols-2 rounded-2xl bg-stone-200/60 p-1"
        role="group"
        aria-label="Izbor nedelje — prevuci levo ili desno"
      >
        <span
          aria-hidden="true"
          className="absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-xl bg-stone-900 shadow-sm"
          style={{
            transform: `translateX(calc(${activeIdx * 100}% + ${clampedDx}px))`,
            transition: dragging ? 'none' : 'transform 340ms cubic-bezier(0.25, 0.9, 0.25, 1)',
          }}
        />
        {tabs.map((start, i) => {
          const on = visualIdx === i
          return (
            <button
              key={start}
              type="button"
              onClick={() => {
                // Posle prevlačenja se klik ne računa.
                if (!moved.current) setWeekStart(start)
              }}
              aria-pressed={weekStart === start}
              className={
                'relative z-10 rounded-xl px-3 py-2.5 text-center transition-colors duration-200 ' +
                (on ? 'text-white' : 'text-stone-600')
              }
            >
              <span className="block text-[15px] font-extrabold leading-tight">{weekTitle(start, thisWeek)}</span>
              <span className={'mt-0.5 block text-[11px] transition-colors duration-200 ' + (on ? 'text-white/70' : 'text-stone-400')}>
                {weekLabel(start)}
              </span>
            </button>
          )
        })}
      </div>
      {isAdmin ? <ScheduleAdmin weekStart={weekStart} /> : <ScheduleWorker weekStart={weekStart} />}

      {isAdmin && <PastSchedules beforeWeek={thisWeek} onOpen={setWeekStart} />}
    </div>
  )
}
