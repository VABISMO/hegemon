import { useEffect } from 'react'
import { Icon } from '../ui/Icons.jsx'

// Each step may switch the sidebar tab and spotlight a UI region.
export const TOUR_STEPS = [
  {
    icon: 'trophy',
    tab: null,
    target: null,
    title: 'Welcome, commander',
    text: (
      <>
        This is <b>HEGEMON</b> — a real-time world war on a real world map, played with real
        country resources. Win by <b>controlling 50% of all territories</b> or by eliminating every
        rival power. Quick tour first — 11 steps, one minute.
      </>
    ),
  },
  {
    icon: 'clock',
    tab: null,
    target: '[data-tour="chrono"]',
    title: 'Time never stops',
    text: (
      <>
        The clock always runs: <b>1 real second = 1 game-day at 1×</b>. Press{' '}
        <span className="kbd">Space</span> to pause and issue orders — like Baldur&rsquo;s Gate.
        Speeds <span className="kbd">1</span> <span className="kbd">2</span> <span className="kbd">3</span>{' '}
        speed things up. The game auto-pauses when your battles start or you are attacked (configurable in ⚙).
      </>
    ),
  },
  {
    icon: 'globe',
    tab: null,
    target: '[data-tour="map"]',
    title: 'Reading the map',
    text: (
      <>
        <b>Click any country</b> to inspect it; scroll to zoom, drag to pan. The number badge is the{' '}
        <b>garrison</b>; pills below it show the <b>unit mix</b> (infantry 🪖, artillery, armor, air);
        the coloured icon is the country&rsquo;s <b>top resource</b>. Dashed outlines are possible
        targets. Hover for a quick card with resources and armed forces — and use the selector at the
        top-right to colour the map by <b>real data</b> (oil, cereal, military…).
      </>
    ),
  },
  {
    icon: 'flag',
    tab: 'territory',
    target: '[data-tour="tab-territory"]',
    title: 'Your territories',
    text: (
      <>
        Lands in <b>your colour</b> are yours. Select one to open its dossier: garrison, monthly
        production, the country&rsquo;s <b>real figures</b>, and every neighbor with{' '}
        <b>Attack</b> / <b>Send</b> buttons. The empty state lists your front lines — click to jump.
      </>
    ),
  },
  {
    icon: 'tank',
    tab: 'territory',
    target: '[data-tour="sidebar"]',
    title: 'Building an army',
    text: (
      <>
        With one of <b>your</b> countries selected you get the recruitment cards. Every unit costs{' '}
        <b>real resources</b> — infantry eats grain, meat, fish and water; armor needs oil, steel and
        minerals; the air force needs everything. <b>Recruitment takes days</b> and appears in the
        War Room tab as a progress bar.
      </>
    ),
  },
  {
    icon: 'move',
    tab: 'territory',
    target: '[data-tour="sidebar"]',
    title: 'Marching',
    text: (
      <>
        Press <b>Send</b> on a neighboring friendly country to move troops — you choose how many and
        see the <b>ETA in days</b>. Marching columns appear on the map with their remaining days.
        Long moves take time: the world does not wait.
      </>
    ),
  },
  {
    icon: 'sword',
    tab: 'orders',
    target: '[data-tour="tab-orders"]',
    title: 'Combat in real time',
    text: (
      <>
        <b>Attack</b> opens the command card: pick your commitment and read the{' '}
        <b>simulated win chance</b>. Battles then resolve <b>one round every four game-days</b> while the
        clock runs — watch live here, <b>reinforce</b> by marching units into the battlefield, or{' '}
        <b>withdraw</b> before your army is wiped. Defenders can evacuate the garrison and keep the
        units, losing only the land.
      </>
    ),
  },
  {
    icon: 'tank',
    tab: 'arsenal',
    target: '[data-tour="tab-arsenal"]',
    title: 'Resources & market',
    text: (
      <>
        Your <b>stock and monthly production</b> for all ten resources, the full{' '}
        <b>unit catalogue</b> with costs and training times, and the <b>market</b>: convert surplus
        into credits or buy whatever your land lacks.
      </>
    ),
  },
  {
    icon: 'eye',
    tab: 'intel',
    target: '[data-tour="tab-intel"]',
    title: 'Intelligence',
    text: (
      <>
        Search any country and open its <b>dossier</b>: real production, <b>armed forces</b> (personnel,
        tanks, aircraft, ships, military spending), current garrisons and relations. Rankings show the
        strongest militaries and economies — know your enemy before you strike.
      </>
    ),
  },
  {
    icon: 'trophy',
    tab: null,
    target: '[data-tour="victory"]',
    title: 'The road to victory',
    text: (
      <>
        The meter up top tracks your <b>world control against the 50% goal</b> — and at year 10 the leading power wins anyway. Regional bonuses pay
        extra credits when you hold every territory of a region. Eliminate a power to strip it from
        the board entirely.
      </>
    ),
  },
  {
    icon: 'book',
    tab: 'rules',
    target: '[data-tour="tab-rules"]',
    title: 'Rules whenever you need them',
    text: (
      <>
        Press <span className="kbd">?</span> for the full manual — time, resources, combat math and
        controls. You can <b>replay this tour</b> from the Rules tab. That&apos;s it, commander:{' '}
        <b>pause, plan, conquer.</b>
      </>
    ),
  },
]

export default function Tutorial({ step, onNext, onBack, onSkip }) {
  useEffect(() => {
    document.querySelectorAll('.tour-focus').forEach((el) => el.classList.remove('tour-focus'))
    const s = TOUR_STEPS[step]
    if (s?.target) document.querySelector(s.target)?.classList.add('tour-focus')
    return () => document.querySelectorAll('.tour-focus').forEach((el) => el.classList.remove('tour-focus'))
  }, [step])

  if (step == null || step < 0 || step >= TOUR_STEPS.length) return null
  const s = TOUR_STEPS[step]
  const last = step === TOUR_STEPS.length - 1

  return (
    <div className="tutorial-card" role="dialog" aria-label="Guided tour">
      <div className="tutorial-card__head">
        <span className="unit-row__icon" style={{ color: 'var(--accent)' }}>
          <Icon name={s.icon} size={18} />
        </span>
        <div>
          <div className="tutorial-card__step">
            STEP {step + 1} / {TOUR_STEPS.length}
          </div>
          <div className="tutorial-card__title">{s.title}</div>
        </div>
        <button className="btn btn--icon btn--ghost" style={{ marginLeft: 'auto' }} onClick={onSkip} title="Skip tour">
          <Icon name="x" size={16} />
        </button>
      </div>

      <div className="tutorial-card__body">{s.text}</div>

      <div className="tutorial-card__foot">
        <div className="tour-dots" aria-hidden="true">
          {TOUR_STEPS.map((_, i) => (
            <span
              key={i}
              className={`tour-dot ${i === step ? 'tour-dot--active' : i < step ? 'tour-dot--done' : ''}`}
            />
          ))}
        </div>
        <button className="btn" onClick={onBack} disabled={step === 0}>
          <Icon name="chevronL" size={14} /> Back
        </button>
        <button className="btn btn--primary" onClick={onNext}>
          {last ? 'Start conquering' : 'Next'} <Icon name={last ? 'flag' : 'chevronR'} size={14} />
        </button>
      </div>
    </div>
  )
}
