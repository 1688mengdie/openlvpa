import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BookOpen, Info, Search, Settings } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { fetchCSRFToken } from '@/api/client'
import { syncBrokerSession } from '@/components/auth/AuthSync'
import {
  BrokerConfigError,
  type BrokerEntry,
  brokerConfigApi,
  brokerStatus,
  sortBrokers,
} from '@/api/broker-config'
import { BrokerAuthSignOut } from '@/components/auth/BrokerAuthSignOut'
import { BrokerSwitchConfirm } from '@/components/auth/BrokerSwitchConfirm'
import { CentredSignInFrame } from '@/components/sign-in/SignInFrame'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/page-loader'
import {
  BROKER_SETUP_PATH,
  brokerConfigPath,
  fetchLiveBroker,
  resumeBrokerSession,
  startBrokerLogin,
} from '@/lib/brokerProfiles'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/authStore'
import { useBrokerStore } from '@/stores/brokerStore'

/** Page controls: 44 on touch widths, 36 on tablets, 32 from 1280. */
const CONTROL = 'h-11 md:h-9 xl:h-8'

const t = (en: string): string =>
  (globalThis as unknown as { __openalgoT?: (s: string) => string }).__openalgoT?.(en) ?? en

type CustomField = {
  key: 'api_key' | 'api_secret'
  label: string
  secret?: boolean
  placeholder: string
  required?: boolean
}

const CUSTOM_BROKER_SPECS: Record<string, { name: string; note: string; fields: CustomField[] }> = {
  cnhistory: {
    name: 'China History Data',
    note: 'Free China A-share and futures historical bars with local cache (no token)',
    fields: [],
  },
  cnquotes: {
    name: 'China Quotes Data',
    note: 'Free China real-time quotes, depth and minute bars (no token)',
    fields: [],
  },
  cntqsdk: {
    name: 'TqSdk Futures',
    note: 'Log in with TqSdk account and password for China futures trading.',
    fields: [
      { key: 'api_key', label: 'TqSdk account', placeholder: 'TqSdk account' },
      { key: 'api_secret', label: 'TqSdk password', secret: true, placeholder: 'TqSdk password' },
    ],
  },
  cngm: {
    name: 'CN GM (Goldminer)',
    note: 'Log in with your GM Token; Account ID is optional for market data only.',
    fields: [
      { key: 'api_key', label: 'GM Token', secret: true, placeholder: 'GM Token' },
      {
        key: 'api_secret',
        label: 'Account ID (optional for market data only)',
        placeholder: 'Account ID (optional for market data only)',
      },
    ],
  },
  yfinance: {
    name: 'Yahoo Finance',
    note: 'Free US & HK stocks daily/intraday bars and quotes (no token)',
    fields: [],
  },
  okx: {
    name: 'OKX Crypto',
    note: 'Free crypto spot bars and quotes from OKX public API (no token)',
    fields: [],
  },
  binance: {
    name: 'Binance Crypto',
    note: 'Free Binance crypto bars and quotes; optional API keys enable trading',
    fields: [
      {
        key: 'api_key',
        label: 'Binance API Key (optional for trading)',
        secret: true,
        required: false,
        placeholder: 'Leave blank for quotes only',
      },
      {
        key: 'api_secret',
        label: 'Binance Secret (optional for trading)',
        secret: true,
        required: false,
        placeholder: 'Leave blank for quotes only',
      },
    ],
  },
  bybit: {
    name: 'Bybit Crypto',
    note: 'Free Bybit crypto bars and quotes (no token)',
    fields: [],
  },
  stooq: {
    name: 'Stooq Daily',
    note: 'Free US daily bars from Stooq CSV (no token)',
    fields: [],
  },
  baostock: {
    name: 'BaoStock A-Shares',
    note: 'Free A-share and index daily/intraday bars via BaoStock (no token)',
    fields: [],
  },
  pytdx: {
    name: 'TongDaXin (TDX)',
    note: 'Free A-share daily/intraday bars and five-level depth from TDX public servers',
    fields: [],
  },
  tushare: {
    name: 'Tushare Pro',
    note: 'Tushare Pro A-share daily and minute bars (token required)',
    fields: [{ key: 'api_key', label: 'Tushare Token', secret: true, placeholder: 'Paste Tushare token' }],
  },
  finnhub: {
    name: 'Finnhub US',
    note: 'US stock quotes and candles from Finnhub (API token required)',
    fields: [{ key: 'api_key', label: 'Finnhub API Token', secret: true, placeholder: 'Paste Finnhub API token' }],
  },
  twelvedata: {
    name: 'Twelve Data',
    note: 'Global stock and FX bars from Twelve Data (API key required)',
    fields: [{ key: 'api_key', label: 'Twelve Data API Key', secret: true, placeholder: 'Paste Twelve Data API key' }],
  },
  moex: {
    name: 'MOEX Russia',
    note: 'Free Russian stock quotes and candles from Moscow Exchange (no token)',
    fields: [],
  },
}
const isCustomBroker = (id: string) => Object.prototype.hasOwnProperty.call(CUSTOM_BROKER_SPECS, id)
const customBrokerName = (broker: BrokerEntry) =>
  CUSTOM_BROKER_SPECS[broker.id] ? t(CUSTOM_BROKER_SPECS[broker.id].name) : broker.name

/** Every card action, full width in its card. */
const CARD_ACTION = cn(CONTROL, 'w-full')

/**
 * Select Broker, a card per broker, as OpenAlgo Desktop has it.
 *
 * Keys can be saved for many brokers; one broker is logged in at a time.
 * "Login with" asks the server to start the sign-in (the broker's own site,
 * the in-app form, or one action with the saved keys). Logging in to another
 * broker while one is live asks first; the server ends that session only
 * when the new sign-in completes.
 */

/** Brokers whose market data needs a paid data subscription. */
const DATA_SUBSCRIPTION_NOTE: Record<string, string> = {
  zerodha: 'Zerodha requires an active Kite Connect data subscription for market data access.',
  dhan: 'Dhan requires an active Data API subscription for market data access.',
}

/**
 * The sentence for a refused broker login, which comes back here as
 * /broker?error=<code>&broker=<id>. Only these fixed sentences are shown: the
 * query string is set by whoever built the link, so its text never reaches
 * the page.
 */
const LOGIN_ERRORS: Record<string, string> = {
  login_not_started:
    'This broker login was not started from OpenAlgo, or it took longer than 10 minutes. Start the broker login again.',
  form_expired: 'This login form has expired. Reload the page and try again.',
  broker_unavailable:
    'This broker could not be logged in to right now. Check its keys under Broker Configuration, then try again.',
  // A login that completed while the logged-in broker still ran Live
  // automation: that broker stays logged in.
  switch_refused:
    'The broker you are logged in to still runs Live strategies or protection, so it stayed logged in. Stop them first, then switch.',
  account_mismatch:
    'This login is for a different account than the client ID saved for this broker. Log in with that account, or change the client ID under Broker Configuration.',
  // The broker did not say which account the login is for, so it was not stored.
  account_unverified:
    'The broker did not confirm which account this login is for, so it was not stored. Log in again.',
  // A sign-out on any device, or a password change, while this broker login
  // was at the broker's site.
  signed_out:
    'Your OpenAlgo sign-in ended while this broker login was in progress. Sign in and log in to the broker again.',
}
const LOGIN_FAILED = 'The broker login did not complete. Try again.'

function loginErrorMessage(code: string): string {
  return Object.hasOwn(LOGIN_ERRORS, code) ? LOGIN_ERRORS[code] : LOGIN_FAILED
}

function StatusBadge({ broker }: { broker: BrokerEntry }) {
  const status = brokerStatus(broker)
  if (status === 'Active') return <Badge variant="profit">Active</Badge>
  if (status === 'Configured') return <Badge variant="secondary">Configured</Badge>
  return <Badge variant="outline">Not Configured</Badge>
}

export default function BrokerSelect() {
  const { user } = useAuthStore()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [filter, setFilter] = useState('')
  const [starting, setStarting] = useState<string | null>(null)
  // The reason a sign-in failed, shown on that broker's card.
  const [cardError, setCardError] = useState<{ broker: string; message: string } | null>(null)
  const [pageError, setPageError] = useState<string | null>(null)
  // A login waiting for the trader to confirm ending the live session.
  const [pendingLogin, setPendingLogin] = useState<{ from: string; to: string } | null>(null)
  // The broker whose Open Dashboard the server refused: its session ended or
  // could not be checked, so its card offers a new sign-in even while the
  // list still marks it active.
  const [reloginBroker, setReloginBroker] = useState<string | null>(null)
  const [customCreds, setCustomCreds] = useState<Record<string, { api_key: string; api_secret: string }>>({})

  const list = useQuery({
    queryKey: ['broker-list'],
    queryFn: brokerConfigApi.list,
    staleTime: 0,
    retry: false,
  })

  // A broker sign-in that failed comes back here with a code for the reason
  // (`/broker?error=...&broker=...`).
  useEffect(() => {
    const code = searchParams.get('error')
    if (!code) return
    const message = loginErrorMessage(code)
    const broker = searchParams.get('broker')
    if (broker) setCardError({ broker, message })
    else setPageError(message)
    // Shown once: a reload does not bring the old reason back.
    setSearchParams({}, { replace: true })
  }, [searchParams, setSearchParams])

  useEffect(() => {
    if (list.error instanceof BrokerConfigError && list.error.status === 401) {
      navigate('/login', { replace: true })
    }
  }, [list.error, navigate])

  const brokers = useMemo(() => sortBrokers(list.data?.brokers ?? []), [list.data])
  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase()
    if (!q) return brokers
    return brokers.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        customBrokerName(b).toLowerCase().includes(q) ||
        b.id.includes(q)
    )
  }, [brokers, filter])
  const nameOf = (id: string) => {
    const found = brokers.find((b) => b.id === id)
    return found ? customBrokerName(found) : id
  }

  // A card error for a broker that is not listed shows at the top instead.
  // Moved while rendering, so the reason is never missing from the page for a
  // frame; clearing the card error ends it.
  if (cardError && list.data && !list.data.brokers.some((b) => b.id === cardError.broker)) {
    setPageError(cardError.message)
    setCardError(null)
  }
  // Once the list no longer marks that broker active, its card offers the
  // sign-in on its own; a later session on it must open the dashboard again.
  if (
    reloginBroker &&
    list.data &&
    !list.data.brokers.some((b) => b.id === reloginBroker && b.active)
  ) {
    setReloginBroker(null)
  }

  const startCustomSignIn = async (broker: BrokerEntry) => {
    setStarting(broker.id)
    setCardError(null)
    setPageError(null)
    useBrokerStore.getState().clearCapabilities()
    try {
      const spec = CUSTOM_BROKER_SPECS[broker.id]
      const creds = customCreds[broker.id] ?? { api_key: '', api_secret: '' }
      const apiKey = creds.api_key.trim()
      const apiSecret = creds.api_secret.trim()
      if (spec && broker.id === 'cntqsdk') {
        if (apiKey || creds.api_secret) {
          await brokerConfigApi.save(broker.id, { api_key: apiKey, api_secret: creds.api_secret }, Boolean(broker.active))
        }
      } else if (spec && broker.id === 'cngm') {
        if (!apiKey && !broker.configured) {
          throw new Error(t('Enter the GM Token to log in to CN GM.'))
        }
        if (apiKey) {
          await brokerConfigApi.save(broker.id, {
            api_key: apiKey,
            api_secret: apiSecret || 'market-only',
          }, Boolean(broker.active))
        }
      } else if (spec && spec.fields.length > 0) {
        if (broker.id === 'binance' && Boolean(apiKey) !== Boolean(apiSecret)) {
          throw new Error(t('Fill in both Binance API Key and Secret, or leave both blank for quotes only.'))
        }
        const missingRequired = spec.fields.some((f) => f.required !== false && !(f.key === 'api_key' ? apiKey : apiSecret))
        const shouldSave = Boolean(apiKey || apiSecret || spec.fields.some((f) => f.required !== false))
        if (shouldSave && !missingRequired) {
          await brokerConfigApi.save(broker.id, {
            api_key: apiKey || creds.api_key,
            api_secret: apiSecret || '-',
          }, Boolean(broker.active))
        } else if (broker.configured && !apiKey && !apiSecret) {
          // Already saved credentials: log in directly.
        } else {
          const label = spec.fields.find((f) => f.required !== false)?.label
          throw new Error(label ? `${t(label)} ${t('is required.')}` : t('The broker login could not be started. Try again.'))
        }
      }
      const csrf = await fetchCSRFToken()
      const startedRes = await fetch('/auth/broker/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrf, Accept: 'application/json' },
        body: JSON.stringify({ broker: broker.id, relogin: reloginBroker === broker.id }),
      })
      const started = await startedRes.json().catch(() => null)
      if (!startedRes.ok || started?.status !== 'success' || typeof started.url !== 'string') {
        throw new Error(started?.message || 'The broker login could not be started. Try again.')
      }
      if (started.url !== '/dashboard') {
        const finishRes = await fetch(started.url, {
          credentials: 'include',
          headers: { Accept: 'application/json' },
        })
        const finished = await finishRes.json().catch(() => null)
        if (!finishRes.ok || finished?.status !== 'success') {
          throw new Error(finished?.message || 'The broker login did not complete. Try again.')
        }
      }
      await syncBrokerSession()
      setReloginBroker(null)
      await refresh()
      navigate('/dashboard')
    } catch (err) {
      setCardError({ broker: broker.id, message: err instanceof Error ? err.message : String(err) })
      await refresh()
      void useBrokerStore.getState().fetchCapabilities()
    } finally {
      setStarting(null)
    }
  }

  // Ask the server to start the sign-in; it answers with where it begins.
  const startSignIn = async (broker: BrokerEntry) => {
    if (isCustomBroker(broker.id)) return startCustomSignIn(broker)
    setStarting(broker.id)
    setCardError(null)
    setPageError(null)
    // This sign-in may replace the logged-in broker's session: an answer
    // about the old session's capabilities still in flight must never be
    // applied after it.
    useBrokerStore.getState().clearCapabilities()
    const started = await startBrokerLogin(broker.id, reloginBroker === broker.id)
    if (started.error !== undefined) {
      setCardError({ broker: broker.id, message: started.error })
      setStarting(null)
      // Refused: the server says which broker is logged in now, not what
      // this page assumed.
      await refresh()
      void useBrokerStore.getState().fetchCapabilities()
      return
    }
    setReloginBroker(null)
    window.location.href = started.url
  }

  // One broker at a time. Logging in to another is confirmed first; the
  // server ends the live session only when the new sign-in completes, so
  // one that fails or is abandoned leaves the logged-in broker connected.
  const handleLogin = async (broker: BrokerEntry) => {
    const live = await fetchLiveBroker(list.data?.logged_in ?? null)
    if (live && live !== broker.id) {
      // Live automation or unsettled orders on the logged-in broker refuse
      // the switch outright (the server enforces it too): say why instead
      // of offering the confirm.
      const refusal = list.data?.switch_refusal
      if (refusal) {
        setCardError({ broker: broker.id, message: refusal })
        await refresh()
        return
      }
      setPendingLogin({ from: live, to: broker.id })
      return
    }
    await startSignIn(broker)
  }

  const confirmLogin = async () => {
    const pending = pendingLogin
    setPendingLogin(null)
    const broker = brokers.find((b) => b.id === pending?.to)
    if (!pending || !broker) return
    await startSignIn(broker)
  }

  // On the web the live broker may have been logged in from another device:
  // this browser joins that session before opening the dashboard.
  const openDashboard = async (broker: BrokerEntry) => {
    setStarting(broker.id)
    setCardError(null)
    const refusal = await resumeBrokerSession()
    if (refusal) {
      setCardError({ broker: broker.id, message: refusal })
      setReloginBroker(broker.id)
      setStarting(null)
      await refresh()
      return
    }
    window.location.href = '/dashboard'
  }

  // Read the broker list again (which broker is logged in, which are saved).
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['broker-list'] })
  }

  // One primary at a time: Open Dashboard when a broker is logged in; in the
  // morning, with none logged in, the first configured broker's Login with.
  const opensDashboard = (broker: BrokerEntry) => broker.active && reloginBroker !== broker.id
  const primaryLogin = shown.some(opensDashboard)
    ? null
    : (shown.find((b) => !opensDashboard(b) && b.configured)?.id ?? null)

  if (list.isLoading) {
    return (
      <CentredSignInFrame>
        <Spinner size={32} aria-hidden={false} aria-label="Loading brokers" />
      </CentredSignInFrame>
    )
  }

  return (
    <CentredSignInFrame place="top">
      <div className="flex w-full max-w-6xl flex-col gap-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="text-2xl leading-8 font-semibold tracking-[-0.02em] font-stretch-[112.5%] text-foreground">
              Select Broker
            </h1>
            <p className="text-sm leading-5 text-text-2">
              {user?.username ? (
                <>
                  Welcome, <span className="font-medium text-foreground">{user.username}</span>.{' '}
                </>
              ) : null}
              Save keys for as many brokers as you like; one broker is logged in at a time.
            </p>
          </div>
          <div className="grid shrink-0 grid-cols-2 items-center gap-2 md:flex md:gap-3">
            <Button asChild variant="outline" className={cn(CONTROL, 'col-span-2')}>
              <Link to={BROKER_SETUP_PATH}>
                <Settings />
                Broker Configuration
              </Link>
            </Button>
            <Button asChild variant="ghost" className={cn(CONTROL, 'text-text-2')}>
              <a href="https://docs.openalgo.in" target="_blank" rel="noopener noreferrer">
                <BookOpen />
                Documentation
              </a>
            </Button>
            <BrokerAuthSignOut className={cn(CONTROL, 'justify-center')} />
          </div>
        </div>

        {(pageError || list.error) && (
          <Alert variant="destructive">
            <AlertDescription>
              {pageError ??
                (list.error instanceof Error
                  ? list.error.message
                  : 'Could not load your brokers. Try again.')}
            </AlertDescription>
          </Alert>
        )}

        <div className="relative w-full md:max-w-sm">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-3"
          />
          <Input
            aria-label="Search brokers"
            placeholder="Search brokers"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className={cn(CONTROL, 'pl-9')}
          />
        </div>

        {shown.length === 0 && !list.error && (
          <p className="text-sm leading-5 text-text-2">No broker matches "{filter}".</p>
        )}

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {shown.map((broker) => {
            const error = cardError?.broker === broker.id ? cardError.message : null
            const note = DATA_SUBSCRIPTION_NOTE[broker.id]
            // A broker with no keys reads as one compact row on a phone: the
            // exchanges at the left and Configure beside them.
            const custom = isCustomBroker(broker.id)
            const compact = !custom && !broker.configured && !broker.active && !error
            return (
              <Card
                key={broker.id}
                data-testid={`broker-card-${broker.id}`}
                className={cn(
                  'relative min-w-0 gap-3 p-4',
                  compact &&
                    'max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:items-end max-md:gap-x-4',
                  // The logged-in broker is the current thing: a 2px accent rule at its left.
                  broker.active &&
                    'before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-brand'
                )}
              >
                <div className="flex items-center justify-between gap-2 max-md:col-span-2">
                  <div className="min-w-0 break-words text-base leading-6 font-semibold text-foreground">
                    {customBrokerName(broker)}
                  </div>
                  <StatusBadge broker={broker} />
                </div>
                <p className="font-mono text-xs leading-4 text-text-2">
                  {broker.exchanges.length > 0
                    ? `Exchanges: ${broker.exchanges.join(', ')}`
                    : 'Exchanges: not listed'}
                </p>
                <div className="mt-auto flex flex-col gap-3">
                  {note && (broker.configured || broker.active) && (
                    <p className="flex gap-2 text-xs leading-4 text-warning">
                      <Info aria-hidden="true" className="size-4 shrink-0" />
                      {note}
                    </p>
                  )}
                  {error && (
                    <Alert variant="destructive" role="alert">
                      <AlertDescription>{error}</AlertDescription>
                    </Alert>
                  )}
                  {custom && CUSTOM_BROKER_SPECS[broker.id].note && (
                    <p className="text-xs leading-4 text-text-2">{t(CUSTOM_BROKER_SPECS[broker.id].note)}</p>
                  )}
                  {custom && CUSTOM_BROKER_SPECS[broker.id].fields.length > 0 && (
                    <div className="flex flex-col gap-2">
                      {CUSTOM_BROKER_SPECS[broker.id].fields.map((f) => (
                        <Input
                          key={f.key}
                          type={f.secret ? 'password' : 'text'}
                          aria-label={t(f.label)}
                          placeholder={t(f.placeholder)}
                          autoComplete="off"
                          value={customCreds[broker.id]?.[f.key] ?? ''}
                          onChange={(e) =>
                            setCustomCreds((prev) => ({
                              ...prev,
                              [broker.id]: {
                                api_key: prev[broker.id]?.api_key ?? '',
                                api_secret: prev[broker.id]?.api_secret ?? '',
                                [f.key]: e.target.value,
                              },
                            }))
                          }
                          disabled={starting !== null}
                        />
                      ))}
                      {broker.fields.find((f) => f.key === 'api_key')?.saved && (
                        <p className="text-xs leading-4 text-text-2">
                          {t('Saved')}: {broker.fields.find((f) => f.key === 'api_key')?.saved}
                        </p>
                      )}
                    </div>
                  )}
                  {custom ? (
                    <Button
                      variant={opensDashboard(broker) || primaryLogin === broker.id ? 'default' : 'secondary'}
                      className={CARD_ACTION}
                      onClick={() => handleLogin(broker)}
                      disabled={starting !== null}
                      data-testid={`custom-login-${broker.id}`}
                    >
                      {starting === broker.id ? (
                        <>
                          <Spinner />
                          Connecting...
                        </>
                      ) : broker.active ? (
                        t('Switch')
                      ) : (
                        t('Login')
                      )}
                    </Button>
                  ) : opensDashboard(broker) ? (
                    <Button
                      className={CARD_ACTION}
                      onClick={() => openDashboard(broker)}
                      disabled={starting !== null}
                    >
                      {starting === broker.id ? (
                        <>
                          <Spinner />
                          Opening...
                        </>
                      ) : (
                        'Open Dashboard'
                      )}
                    </Button>
                  ) : broker.configured ? (
                    <Button
                      variant={primaryLogin === broker.id ? 'default' : 'secondary'}
                      className={CARD_ACTION}
                      onClick={() => handleLogin(broker)}
                      disabled={starting !== null}
                    >
                      {starting === broker.id ? (
                        <>
                          <Spinner />
                          Connecting...
                        </>
                      ) : (
                        `Login with ${broker.name}`
                      )}
                    </Button>
                  ) : (
                    <Button
                      asChild
                      variant="outline"
                      className={cn(CARD_ACTION, compact && 'max-md:w-auto max-md:px-4')}
                    >
                      <Link to={brokerConfigPath(broker.id)}>Configure</Link>
                    </Button>
                  )}
                  {broker.configured && (
                    <div className="text-center text-xs leading-4">
                      <Link
                        to={brokerConfigPath(broker.id)}
                        className="inline-flex h-11 items-center rounded-sm text-text-2 underline md:h-6 underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        aria-label={`Edit ${broker.name} keys`}
                      >
                        Edit keys
                      </Link>
                    </div>
                  )}
                </div>
              </Card>
            )
          })}
        </div>
      </div>

      <BrokerSwitchConfirm
        from={pendingLogin ? nameOf(pendingLogin.from) : null}
        to={pendingLogin ? nameOf(pendingLogin.to) : ''}
        onCancel={() => setPendingLogin(null)}
        onConfirm={confirmLogin}
      />
    </CentredSignInFrame>
  )
}
