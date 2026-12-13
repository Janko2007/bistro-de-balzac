import { NavLink, Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { APP_NAME, supabase } from '../lib/supabaseClient'
import { cx } from '../lib/utils'
import { clearPersistedState } from '../lib/persist'
import { detectPlatform } from '../lib/platform'
import { getPayPeriod, loadPayPeriod } from '../lib/payperiod'
import { loadBadges } from '../lib/badges'
import { deriveTheme, useThemeColor } from '../lib/theme'
import Avatar from './Avatar'
import InstallPrompt from './InstallPrompt'
import { FullPageLoader } from './ui'
import AnnouncementGate from './AnnouncementGate'

/* Vreme pravljenja verzije — upisuje ga Vite pri objavi (vidi vite.config.js).
   U razvoju te promenljive nema, pa stoji rezerva. */

/* Ikone (inline SVG — bez dodatnih biblioteka) */
const icons = {
  plus: 'M12 5v14M5 12h14',
  // Beležnica sa štikliranom stavkom — popis
  clipboard: 'M16 4h2a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h2M9 2h6a1 1 0 011 1v2a1 1 0 01-1 1H9a1 1 0 01-1-1V3a1 1 0 011-1zM9 14l2 2 4-4',
  list: 'M4 6h16M4 12h16M4 18h16',
  grid: 'M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v4H4zM14 15h6v4h-6z',
  box: 'M4 7l8-4 8 4v10l-8 4-8-4V7zM4 7l8 4 8-4M12 11v10',
  // Dvoje ljudi: prednji ceo, zadnji naznačen glavom i ramenom iza njega.
  users: 'M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M13 7a4 4 0 11-8 0 4 4 0 018 0M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75',
  money: 'M12 2v20M17 6.5C17 4.6 14.8 3.5 12 3.5S7 4.6 7 6.5 9.2 10 12 10s5 1.1 5 3.5-2.2 3.5-5 3.5-5-1.1-5-3.5',
  // Čovečuljak — profil radnika
  user: 'M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M16 7a4 4 0 11-8 0 4 4 0 018 0',
  // Novčanica sa kovanicom u sredini — uplate pazara
  // Kalendar — raspored smena
  calendar: 'M4 6a2 2 0 012-2h12a2 2 0 012 2v13a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM4 10h16M8 2v4M16 2v4',
  // Zupčanik — podešavanja
  gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z',
  bank: 'M4 6h16a2 2 0 012 2v8a2 2 0 01-2 2H4a2 2 0 01-2-2V8a2 2 0 012-2zM12 9.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5M6 10v4M18 10v4',
}

function Icon({ path, className = 'h-5 w-5', weight = 2 }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={weight}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  )
}

/**
 * Pamti dokle si skrolovao na svakom ekranu.
 *
 * Povratak nazad (npr. iz otvorenog izveštaja na spisak) vraća te tačno tamo
 * gde si stao, a otvaranje novog ekrana kreće od vrha.
 */
function useScrollMemory() {
  const location = useLocation()
  const navType = useNavigationType()
  const positions = useRef(new Map())
  // Glavne sekcije (donja navigacija) pamte mesto i kad im se vraćaš dodirom
  // na njih, ne samo strelicom nazad — nastavljaš gde si stao.
  const byPath = useRef(new Map())

  useEffect(() => {
    const key = location.key
    const path = location.pathname
    const isSection = !path.startsWith('/izvestaj')
    const saved = positions.current.get(key) ?? (isSection ? byPath.current.get(path) : undefined)

    let frame = 0
    if (typeof saved === 'number' && (navType === 'POP' || isSection)) {
      // Lista se često tek učitava — skrol se pokušava dok stranica ne naraste
      // do pozicije na kojoj si stao (najviše oko dve sekunde).
      const startedAt = performance.now()
      const restore = () => {
        window.scrollTo(0, saved)
        const reached = Math.abs(window.scrollY - saved) < 2
        if (!reached && performance.now() - startedAt < 2000) frame = requestAnimationFrame(restore)
      }
      frame = requestAnimationFrame(restore)
    } else {
      window.scrollTo(0, 0)
    }

    return () => {
      cancelAnimationFrame(frame)
      positions.current.set(key, window.scrollY)
      if (isSection) byPath.current.set(path, window.scrollY)
    }
  }, [location.key, location.pathname, navType])
}

/**
 * Donja traka prema telefonu:
 *   iPhone  — lebdeće staklo sa pločicom koja klizi
 *   Android — ista pločica i boje, ali traka je pripojena uz dno ekrana
 *   ostalo  — kako je bilo
 */
const NAV_LOOK = {
  other: {
    bar: 'border-t border-stone-200/80 bg-white/90 shadow-[0_-8px_24px_-12px_rgba(28,25,23,0.18)] backdrop-blur-xl',
    pill: 'h-11 w-[72px] rounded-2xl',
    pillOn: 'bg-brand-100/80 shadow-sm',
    icon: 'h-[26px] w-[26px]',
  },
}
export default function Layout() {
  const { profile, isAdmin, signOut } = useAuth()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  // Bedževi koje ova osoba ima — učitavaju se kad se otvori meni profila.
  const [myBadges, setMyBadges] = useState([])
  useEffect(() => {
    if (!menuOpen || !profile?.id) return undefined
    let active = true
    ;(async () => {
      try {
        const [all, mine] = await Promise.all([
          loadBadges(),
          supabase.from('worker_badges').select('badge_id').eq('profile_id', profile.id),
        ])
        const ids = new Set((mine.data ?? []).map((r) => r.badge_id))
        if (active) setMyBadges(all.filter((b) => ids.has(b.id)))
      } catch {
        /* bedževi su dodatak — meni radi i bez njih */
      }
    })()
    return () => {
      active = false
    }
  }, [menuOpen, profile?.id])

  useScrollMemory()
  const platform = useMemo(detectPlatform, [])
  const isAndroid = platform === 'android'
  // iPhone i Android dele istu traku sa pločicom koja klizi; ostali imaju staru.
  const isIos = platform === 'ios' || isAndroid
  const look = NAV_LOOK.other
  const { pathname } = useLocation()

  // Strelica na vrh se pojavi tek kad se stranica pomeri nadole.
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 320)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Lebdeća traka na iPhone-u je viša; ostali ekrani (donje trake sa dugmadima,
  // obaveštenja) dižu se za toliko preko ove promenljive.
  useEffect(() => {
    const root = document.documentElement
    // Na iPhone-u se visina računa tako da, zajedno sa env(safe-area-inset-bottom) kod ostalih
    // elemenata, dugmad ostanu tačno iznad lebdeće trake.
    const iosHeight = 'calc(70px + max(10px, env(safe-area-inset-bottom, 0px) * 0.5) - env(safe-area-inset-bottom, 0px))'
    root.style.setProperty('--nav-h', isAndroid ? '63px' : isIos ? iosHeight : '57px')
    // Donje trake sa dugmadima (izveštaj, popis) na iPhone-u se spuštaju do dna ekrana, pod
    // lebdeću traku, da između dve trake nema providnog procepa kroz koji se vidi sadržaj.
    const underFloating = isIos
    root.style.setProperty(
      '--bar-bottom',
      underFloating ? '0px' : 'calc(var(--nav-h) + env(safe-area-inset-bottom, 0px))',
    )
    root.style.setProperty(
      '--bar-pad',
      underFloating ? 'calc(var(--nav-h) + env(safe-area-inset-bottom, 0px))' : '0px',
    )
    return () => {
      root.style.removeProperty('--nav-h')
      root.style.removeProperty('--bar-bottom')
      root.style.removeProperty('--bar-pad')
    }
  }, [isIos, isAndroid])

  // Obračunski period podešava admin — učitava se pri prijavi, pa se ekran osveži.
  const [periodVersion, setPeriodVersion] = useState(0)
  useEffect(() => {
    if (!profile?.id) return undefined
    let active = true
    const before = JSON.stringify(getPayPeriod())
    loadPayPeriod().then((cfg) => {
      if (active && JSON.stringify(cfg) !== before) setPeriodVersion((v) => v + 1)
    })
    return () => {
      active = false
    }
  }, [profile?.id])

  // Boju gornje i donje trake bira svako za sebe: radnik u Profilu, admin u Radnici (dno).
  const themeColor = useThemeColor(profile?.id)
  const theme = deriveTheme(themeColor)

  // Boja trake pregledača/telefona prati izabranu boju.
  const headerColor = theme?.headerBg ?? null
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]')
    if (!meta) return undefined
    if (!meta.dataset.original) meta.dataset.original = meta.getAttribute('content') ?? ''
    meta.setAttribute('content', headerColor ?? meta.dataset.original)
    return undefined
  }, [headerColor])

  const navItems = isAdmin
    ? [
        { to: '/', label: 'Pregled', icon: icons.grid, end: true },
        { to: '/radnici', label: 'Radnici', icon: icons.users },
        { to: '/raspored', label: 'Raspored', icon: icons.calendar },
        { to: '/novi-popis', label: 'Popis', icon: icons.clipboard },
        { to: '/podesavanja', label: 'Postavke', icon: icons.gear },
      ]
    : [
        { to: '/', label: 'Novi popis', icon: icons.clipboard, end: true },
        { to: '/raspored', label: 'Raspored', icon: icons.calendar },
        { to: '/profil', label: 'Profil', icon: icons.user },
      ]

  async function handleSignOut() {
    setMenuOpen(false)
    clearPersistedState()
    await signOut()
    navigate('/prijava', { replace: true })
  }

  return (
    // Dole ima mesta za donju navigaciju — na iPhone-u i za prostor iznad
    // crte za gašenje aplikacije, da poslednja kartica ne ostane ispod nje.
    <div
      className={cx(
        'min-h-screen bg-stone-100 lg:pb-0',
        isAndroid
          ? 'pb-[calc(86px+env(safe-area-inset-bottom,0px))]'
          : isIos
            ? 'pb-[calc(var(--nav-h,70px)+env(safe-area-inset-bottom,0px)+18px)]'
            : 'pb-[calc(76px+env(safe-area-inset-bottom,0px))]',
      )}
    >
      {/* ---------- Gornja traka ---------- */}
      <header
        className="sticky top-0 z-30 border-b border-ink-800 bg-ink text-white safe-top"
        style={theme ? { backgroundColor: theme.headerBg, borderColor: theme.headerBorder, color: theme.headerText } : undefined}
      >
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <img
            src="/icons/icon-192.png"
            alt=""
            className="h-9 w-9 shrink-0 rounded-lg"
          />
          {/* Naziv je na sredini; logo levo i slika profila desno su iste širine.
              Na računaru, gde stoji i navigacija, naziv ostaje uz logo. */}
          <div className="flex h-9 min-w-0 flex-1 items-center justify-center text-center lg:justify-start lg:text-left">
            {/* Strelica izlazi tek kad se skroluje nadole; plutaju desno od naziva, pa naziv
                ostaje tačno na sredini. Klik vraća na vrh stranice. */}
            <p
              className={cx(
                'relative max-w-full text-[15px] font-bold leading-none',
                'transition-transform duration-[420ms] ease-[cubic-bezier(0.25,0.9,0.25,1)] motion-reduce:transition-none',
                // Naziv klizne ulevo za pola širine strelice, pa par naziv + strelica ostaje na sredini.
                scrolled && '-translate-x-[19px] lg:translate-x-0',
              )}
            >
              <span
                className={cx('block truncate', scrolled && 'cursor-pointer')}
                onClick={() => scrolled && window.scrollTo({ top: 0, behavior: 'smooth' })}
              >
                {APP_NAME}
              </span>
              <button
                type="button"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                aria-label="Nazad na vrh stranice"
                title="Na vrh"
                tabIndex={scrolled ? 0 : -1}
                className={cx(
                  'absolute left-full top-1/2 ml-2.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center',
                  'rounded-full bg-white/15 text-white hover:bg-white/25 motion-reduce:transition-none',
                  'transition-[opacity,transform,background-color] duration-[380ms] ease-[cubic-bezier(0.25,0.9,0.25,1)]',
                  // Izlazi iz naziva: najpre klizne ulevo, a tek zatim se pojavi i naraste (blago kašnjenje).
                  scrolled
                    ? 'translate-x-0 scale-100 opacity-100 delay-100 active:scale-90'
                    : 'pointer-events-none -translate-x-3 scale-50 opacity-0',
                )}
              >
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 19V5M5 12l7-7 7 7" />
                </svg>
              </button>
            </p>
          </div>

          {/* Desktop navigacija */}
          <nav className="hidden items-center gap-1 lg:flex">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                aria-label={item.label}
                title={item.label}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cx(
                    'flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition',
                    isActive ? 'bg-ink-800 text-white' : 'text-stone-300 hover:bg-ink-800/60',
                  )
                }
                style={({ isActive }) =>
                  theme && isActive ? { backgroundColor: theme.headerActive } : undefined
                }
              >
                <Icon path={item.icon} className={isAdmin ? 'h-4 w-4' : 'h-5 w-5'} />
                {isAdmin && item.label}
              </NavLink>
            ))}
          </nav>

          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              className="rounded-full transition hover:opacity-90"
              aria-label="Meni naloga"
            >
              <Avatar
                name={profile?.full_name}
                path={profile?.avatar_path}
                className={cx('h-9 w-9 text-xs text-white', theme ? 'bg-white/20' : 'bg-ink-700')}
              />
            </button>

            {menuOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
                <div className="absolute right-0 z-20 mt-2 w-56 overflow-hidden rounded-xl border border-stone-200 bg-white text-stone-900 shadow-xl">
                  <div className="flex flex-col items-center gap-2 border-b border-stone-100 px-4 pb-3.5 pt-4 text-center">
                    <Avatar
                      name={profile?.full_name}
                      path={profile?.avatar_path}
                      className="h-12 w-12 bg-stone-200 text-base text-stone-700"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold leading-tight">{profile?.full_name}</p>
                      <p className="mt-0.5 text-xs text-stone-400">{isAdmin ? 'Admin' : 'Radnik'}</p>
                    </div>
                    {myBadges.length > 0 && (
                      <ul className="flex flex-wrap justify-center gap-1 pt-0.5">
                        {myBadges.map((b) => (
                          <li
                            key={b.id}
                            title={b.name}
                            aria-label={b.name}
                            className="flex h-6 w-6 items-center justify-center rounded-full bg-stone-100 text-[13px] leading-none"
                          >
                            {b.icon}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="p-2">
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold text-rose-600 transition hover:bg-rose-50 active:bg-rose-100"
                    >
                      <svg
                        className="h-4 w-4 shrink-0"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.25"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
                      </svg>
                      Odjavi se
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* ---------- Sadržaj ---------- */}
      <main className="mx-auto w-full max-w-6xl px-4 py-5">
        <Suspense fallback={<FullPageLoader />}>
          <Outlet key={periodVersion} />
        </Suspense>
      </main>

      <InstallPrompt />

      {/* Obaveštenja koja iskaču jednom — čim se radnik prijavi ili vrati u aplikaciju. */}
      <AnnouncementGate />

      {/* ---------- Donja navigacija na iPhone-u: lebdeće staklo ---------- */}
      {isIos && (
        <nav className={cx('ios-wrap lg:hidden', isAndroid && 'is-android')} aria-label="Glavna navigacija">
          {(() => {
            const count = navItems.length
            const active = navItems.findIndex((item) =>
              item.end ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`),
            )
            // Boja izabrana u Profilu ima prednost nad podrazumevanom narandžastom.
            const vars = theme
              ? {
                  '--ios-ink': theme.navActive,
                  '--ios-tint': `${theme.navActive}24`,
                  '--ios-ring': `${theme.navActive}40`,
                  '--ios-glow': `${theme.navActive}55`,
                }
              : undefined
            return (
              <div className="ios-bar" style={vars}>
                <div className="ios-grid" style={{ gridTemplateColumns: `repeat(${count}, 1fr)` }}>
                  <span
                    className="ios-pill"
                    style={{
                      width: `${100 / count}%`,
                      transform: `translateX(${Math.max(active, 0) * 100}%)`,
                      opacity: active < 0 ? 0 : 1,
                    }}
                    aria-hidden="true"
                  >
                    <span className="ios-pill-fill" />
                    <span className="ios-pill-shine" />
                  </span>
                  {navItems.map((item, index) => (
                    <NavLink
                      key={item.to}
                      aria-label={item.label}
                      title={item.label}
                      to={item.to}
                      end={item.end}
                      className={cx('ios-tab', index === active && 'is-active')}
                    >
                      <Icon
                        path={item.icon}
                        className="h-[25px] w-[25px]"
                        weight={index === active ? 2.4 : 2}
                      />
                    </NavLink>
                  ))}
                </div>
              </div>
            )
          })()}
        </nav>
      )}

      {/* ---------- Donja navigacija (ostali telefoni i računar) ---------- */}
      {/* Fiksna visina i zabranjen prelom teksta — dugmad stoje na istom
          mestu bez obzira na to koja je sekcija otvorena. */}
      <nav
        className={cx('fixed inset-x-0 bottom-0 z-30 safe-bottom lg:hidden', look.bar, isIos && 'hidden')}
        style={theme ? { backgroundColor: theme.navBg, borderColor: theme.navBorder } : undefined}
      >
        <div className="mx-auto flex max-w-lg px-1.5">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              aria-label={item.label}
              title={item.label}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cx(
                  'group flex h-[56px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5',
                  'text-[11px] font-semibold transition-colors',
                  isActive ? 'text-brand-600' : 'text-stone-400 hover:text-stone-600',
                )
              }
              style={({ isActive }) => (theme && isActive ? { color: theme.navActive } : undefined)}
            >
              {({ isActive }) => (
                <>
                  {/* Aktivna sekcija: znak u blagoj pločici boje aplikacije. */}
                  <span
                    className={cx(
                      'flex items-center justify-center transition-all duration-200',
                      look.pill,
                      isActive ? look.pillOn : 'group-active:bg-stone-100',
                    )}
                    style={isActive && theme ? { backgroundColor: `${theme.navActive}24` } : undefined}
                  >
                    <Icon
                      path={item.icon}
                      className={cx(look.icon, isActive && 'scale-105')}
                    />
                  </span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>    </div>
  )
}
