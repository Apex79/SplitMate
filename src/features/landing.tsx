import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react'
import {
  ArrowDown,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Check,
  ChevronDown,
  CircleCheck,
  Clock3,
  CreditCard,
  History,
  ImagePlus,
  LayoutGrid,
  Menu,
  Minus,
  Plus,
  QrCode,
  Receipt,
  Split,
  Users,
  Utensils,
  X,
  Zap,
} from 'lucide-react'
import { Brand, Button } from '../components/ui'
import { ThemeControl } from '../lib/theme'
import { currency, equalShares } from '../utils/money'

const githubUrl = import.meta.env.VITE_GITHUB_URL
const showGitHub = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/?$/.test(githubUrl ?? '')

const links = [
  ['Features', '#features'],
  ['How it works', '#how-it-works'],
  ['FAQ', '#faq'],
]
const features = [
  [Split, 'Split your way', 'Divide expenses equally or set each person’s exact share.'],
  [
    Users,
    'Groups that make sense',
    'Keep hostel bills, trips and shared plans in their own groups.',
  ],
  [Zap, 'Settle with UPI', 'Open your preferred UPI app to pay someone directly.'],
  [
    QrCode,
    'Amount-specific QR codes',
    'Scan a QR with the recipient and exact amount already filled in.',
  ],
  [
    ImagePlus,
    'Optional payment proof',
    'Attach a screenshot when you mark a payment as submitted.',
  ],
  [
    CircleCheck,
    'Confirm settlements',
    'The recipient reviews and confirms each submitted payment.',
  ],
  [Bell, 'Stay in the loop', 'See payment requests and settlement updates in one place.'],
  [History, 'Clear settlement history', 'Look back at what was paid, when, and by whom.'],
] as const
const steps = [
  'Create or join a group',
  'Add an expense and choose who’s in',
  'Friends receive their payment requests',
  'Pay through UPI and confirm the settlement',
]
const faqs = [
  [
    'Is SplitMate free?',
    'Yes. You can create groups, split expenses and track settlements for free.',
  ],
  [
    'Does SplitMate handle or store money?',
    'Payments move directly between people through their UPI apps. SplitMate tracks requests and manually confirmed settlements. It is not a payment gateway.',
  ],
  [
    'How do UPI payments work?',
    'Open a payment request to launch a UPI app, scan a payment QR, or copy the recipient’s UPI ID. Send the payment externally, then mark it as submitted in SplitMate.',
  ],
  [
    'How are payments confirmed?',
    'The recipient checks their UPI account and then confirms or rejects the submission. SplitMate does not automatically verify bank payments.',
  ],
  [
    'Can I install SplitMate on my phone?',
    'Yes. Use Install or Add to Home Screen from a supported browser.',
  ],
  [
    'Can I split expenses unevenly?',
    'Yes. Choose a custom split and enter each participant’s share. The shares need to add up to the full expense.',
  ],
]

function Reveal({ children, className }: { children: ReactNode; className?: string }) {
  const reduced = useReducedMotion()
  return (
    <motion.div
      className={className}
      initial={reduced ? false : { opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.36 }}
    >
      {children}
    </motion.div>
  )
}

function Preview() {
  return (
    <div className="preview-wrap" aria-label="Illustrative SplitMate dashboard">
      <div className="preview-glow" />
      <div className="preview-frame">
        <div className="preview-top">
          <span>
            <i />
            <i />
            <i />
          </span>
          <span className="preview-title">SplitMate</span>
          <span className="preview-live">
            <i /> APP PREVIEW
          </span>
        </div>
        <div className="preview-body">
          <aside className="preview-rail">
            <LayoutGrid size={16} />
            <Users size={16} />
            <Receipt size={16} />
            <History size={16} />
            <span className="preview-avatar">A</span>
          </aside>
          <div className="preview-content">
            <div className="preview-greeting">
              <div>
                <div>YOUR OVERVIEW</div>
                <strong>Hey, Alex</strong>
              </div>
              <Bell size={17} />
            </div>
            <div className="preview-balance">
              <span>Net balance</span>
              <strong>
                +₹1,240<span>.00</span>
              </strong>
              <div>
                <span>
                  <ArrowDownLeft size={13} /> To receive <b>₹1,680</b>
                </span>
                <span>
                  <ArrowUpRight size={13} /> You owe <b>₹440</b>
                </span>
              </div>
            </div>
            <div className="preview-list-title">
              Recent expenses{' '}
              <span>
                View all <ArrowRight size={11} />
              </span>
            </div>
            <div className="preview-expense">
              <span className="preview-tile">
                <Utensils size={16} />
              </span>
              <div>
                <b>Dinner at Social</b>
                <span>Hostel crew · Today</span>
              </div>
              <strong>₹600.00</strong>
            </div>
            <div className="preview-expense">
              <span className="preview-tile purple">
                <CreditCard size={16} />
              </span>
              <div>
                <b>Weekend groceries</b>
                <span>Roommates · Yesterday</span>
              </div>
              <strong>₹840.00</strong>
            </div>
          </div>
        </div>
      </div>
      <div className="float-card float-payment">
        <span className="preview-tile">
          <CircleCheck size={20} />
        </span>
        <div>
          <b>Payment confirmed</b>
          <span>Riya settled ₹120.00</span>
        </div>
      </div>
      <div className="float-card float-split">
        <span className="preview-tile purple">
          <Split size={19} />
        </span>
        <div>
          <b>Dinner split</b>
          <span>₹120 per person</span>
        </div>
      </div>
    </div>
  )
}

function AnimatedMoney({ value }: { value: number }) {
  const reduced = useReducedMotion()
  const count = useMotionValue(value)
  const display = useTransform(count, (current) => currency(Math.round(current)))
  useEffect(() => {
    if (reduced) {
      count.set(value)
      return
    }
    const animation = animate(count, value, { duration: 0.25 })
    return () => animation.stop()
  }, [value, count, reduced])
  return (
    <>
      <motion.span aria-hidden="true">{display}</motion.span>
      <span className="sr-only">{currency(value)}</span>
    </>
  )
}

function SplitDemo() {
  const [amount, setAmount] = useState(600)
  const [people, setPeople] = useState(5)
  const ids = Array.from({ length: people }, (_, index) => String(index))
  const shares = Object.values(equalShares(amount * 100, ids))
  const receive = amount * 100 - shares[0]
  return (
    <section id="demo" className="landing-section demo-section">
      <div className="landing-container">
        <Reveal className="demo-grid">
          <div className="demo-copy">
            <span className="eyebrow">
              <Split size={15} /> INTERACTIVE DEMO
            </span>
            <h2>
              Try splitting an
              <br className="desktop-only" /> expense.
            </h2>
            <p>
              Dinner with friends? Change the amount or number of people and see exactly how the
              bill would be split.
            </p>
            <span className="demo-caption">
              <CircleCheck size={15} /> This demo creates no expenses.
            </span>
          </div>
          <div className="demo-card">
            <div className="demo-card-title">
              <span className="tile">
                <Utensils size={21} />
              </span>
              <div>
                <h3>Dinner with friends</h3>
                <p>Equal split</p>
              </div>
            </div>
            <label className="range-label" htmlFor="demo-amount">
              Total amount <strong>{currency(amount * 100)}</strong>
            </label>
            <input
              id="demo-amount"
              type="range"
              min="100"
              max="5000"
              step="10"
              value={amount}
              onChange={(event) => setAmount(Number(event.target.value))}
            />
            <div className="range-endpoints">
              <span>₹100</span>
              <span>₹5,000</span>
            </div>
            <div className="people-row">
              <span>
                People <small>Including you</small>
              </span>
              <div className="stepper">
                <button
                  aria-label="Remove one person"
                  disabled={people <= 2}
                  onClick={() => setPeople(people - 1)}
                >
                  <Minus size={15} />
                </button>
                <output aria-label="Number of people">{people}</output>
                <button
                  aria-label="Add one person"
                  disabled={people >= 12}
                  onClick={() => setPeople(people + 1)}
                >
                  <Plus size={15} />
                </button>
              </div>
            </div>
            <div className="demo-results" aria-live="polite">
              <div>
                <span>Per person</span>
                <strong>
                  <AnimatedMoney value={Math.min(...shares)} />
                  {Math.min(...shares) !== Math.max(...shares) && (
                    <small>–{currency(Math.max(...shares))}</small>
                  )}
                </strong>
              </div>
              <div>
                <span>You’d receive</span>
                <strong>
                  <AnimatedMoney value={receive} />
                </strong>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  )
}

export function Landing() {
  const [menu, setMenu] = useState(false)
  const [faq, setFaq] = useState<number | null>(null)
  const reduced = useReducedMotion()
  return (
    <div className="landing">
      <header className="landing-header">
        <div className="landing-container nav">
          <Brand />
          <nav aria-label="Main navigation" className="desktop-nav">
            {links.map(([label, href]) => (
              <a key={href} href={href}>
                {label}
              </a>
            ))}
          </nav>
          <div className="nav-actions">
            <ThemeControl compact />
            <Link className="nav-login" to="/login">
              Log in
            </Link>
            <Button asChild className="nav-cta">
              <Link to="/register">
                Get started <ArrowRight size={15} />
              </Link>
            </Button>
            <button
              className="icon-button mobile-menu-button"
              aria-controls="landing-mobile-menu"
              aria-expanded={menu}
              aria-label={menu ? 'Close navigation' : 'Open navigation'}
              onClick={() => setMenu(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </div>
        <AnimatePresence>
          {menu && (
            <motion.nav
              id="landing-mobile-menu"
              className="mobile-menu"
              aria-label="Mobile navigation"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
            >
              {links.map(([label, href]) => (
                <a key={href} href={href} onClick={() => setMenu(false)}>
                  {label}
                </a>
              ))}
              <Link to="/login">Log in</Link>
              <Link to="/register">Get started</Link>
            </motion.nav>
          )}
        </AnimatePresence>
      </header>
      <main>
        <section className="hero">
          <div className="landing-container hero-grid">
            <motion.div
              className="hero-copy"
              initial={reduced ? false : 'hidden'}
              animate="visible"
              variants={{ visible: { transition: { staggerChildren: 0.08 } } }}
            >
              {[
                <h1>
                  Split expenses.
                  <br />
                  <em>Not friendships.</em>
                </h1>,
                <p>
                  Share expenses, track who owes what, and settle directly through UPI. Spend less
                  time calculating and more time with your friends.
                </p>,
                <div className="hero-actions">
                  <motion.div whileTap={reduced ? undefined : { scale: 0.97 }}>
                    <Button asChild>
                      <Link to="/register">
                        Get started free <ArrowRight size={17} />
                      </Link>
                    </Button>
                  </motion.div>
                  <Button asChild variant="outline">
                    <a href="#how-it-works">
                      See how it works <ArrowDown size={16} />
                    </a>
                  </Button>
                </div>,
                <div className="hero-notes">
                  <span>
                    <Check size={15} /> Free to use
                  </span>
                  <span>
                    <Check size={15} /> Direct UPI payments
                  </span>
                </div>,
              ].map((child, index) => (
                <motion.div
                  key={index}
                  variants={{ hidden: { opacity: 0, y: 13 }, visible: { opacity: 1, y: 0 } }}
                >
                  {child}
                </motion.div>
              ))}
            </motion.div>
            <motion.div
              className="hero-visual"
              initial={reduced ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55 }}
            >
              <Preview />
            </motion.div>
          </div>
        </section>
        <SplitDemo />
        <section id="features" className="landing-section">
          <div className="landing-container">
            <Reveal className="section-intro">
              <span className="eyebrow">
                <LayoutGrid size={15} /> FEATURES
              </span>
              <h2>Everything you need to settle up.</h2>
              <p>From the first expense to the final payment.</p>
            </Reveal>
            <Reveal className="feature-grid">
              {features.map(([Icon, title, description]) => (
                <article className="feature-card" key={title}>
                  <span className="tile">
                    <Icon size={21} />
                  </span>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </article>
              ))}
            </Reveal>
          </div>
        </section>
        <section id="how-it-works" className="landing-section tinted-section">
          <div className="landing-container">
            <Reveal className="section-intro">
              <span className="eyebrow">
                <Clock3 size={15} /> HOW IT WORKS
              </span>
              <h2>From split to settled.</h2>
            </Reveal>
            <Reveal className="steps-grid">
              {steps.map((step, index) => (
                <div className="step" key={step}>
                  <span className="tile">{index + 1}</span>
                  <h3>{step}</h3>
                </div>
              ))}
            </Reveal>
          </div>
        </section>
        <section id="faq" className="landing-section">
          <div className="landing-container faq-grid">
            <Reveal className="section-intro">
              <span className="eyebrow">FAQ</span>
              <h2>Common questions.</h2>
            </Reveal>
            <Reveal>
              {faqs.map(([question, answer], index) => (
                <div className="faq-item" key={question}>
                  <button
                    aria-expanded={faq === index}
                    aria-controls={`faq-${index}`}
                    onClick={() => setFaq(faq === index ? null : index)}
                  >
                    {question}
                    <ChevronDown size={19} />
                  </button>
                  <div id={`faq-${index}`}>
                    <AnimatePresence initial={false}>
                      {faq === index && (
                        <motion.p
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                        >
                          {answer}
                        </motion.p>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              ))}
            </Reveal>
          </div>
        </section>
        <section className="landing-section final-cta">
          <div className="landing-container">
            <Reveal>
              <h2>Split smarter. Settle faster.</h2>
              <Button asChild>
                <Link to="/register">
                  Get started free <ArrowRight size={17} />
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/demo">Try the app demo</Link>
              </Button>
            </Reveal>
          </div>
        </section>
      </main>
      <footer className="landing-footer">
        <div className="landing-container footer-row">
          <Brand />
          <nav aria-label="Footer">
            {links.map(([label, href]) => (
              <a key={href} href={href}>
                {label}
              </a>
            ))}
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
            {showGitHub && <a href={githubUrl}>GitHub</a>}
          </nav>
        </div>
      </footer>
    </div>
  )
}
