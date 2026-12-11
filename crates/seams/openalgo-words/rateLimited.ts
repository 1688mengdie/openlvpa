import { wordFor } from '@/i18n/words'

export default function RateLimited() {
  const [countdown, setCountdown] = useState(60)
  const [canRetry, setCanRetry] = useState(false)

  useEffect(() => {
    if (countdown > 0) {
      const timer = setTimeout(() => setCountdown(countdown - 1), 1000)
      return () => clearTimeout(timer)
    } else {
      setCanRetry(true)
    }
  }, [countdown])

  const handleRetry = () => {
    const referrer = document.referrer
    if (referrer?.includes(window.location.origin)) {
      window.location.href = referrer
    } else {
      window.location.href = '/dashboard'
    }
  }

  return (
    <div className="min-h-[calc(100vh-16rem)] flex items-center justify-center p-4">
      <div className="text-center max-w-md">
        <div className="mb-8">
          <img
            src="/images/yoga.png"
            alt={wordFor('error.meditation')}
            className="w-64 h-64 mx-auto animate-float"
            onError={(e) => {
              e.currentTarget.style.display = 'none'
            }}
          />
        </div>

        <h1 className="text-5xl font-bold mb-4">
          <span className="text-orange-500">429</span> - {wordFor('page.tooManyRequests')}
        </h1>

        <p className="text-xl text-muted-foreground mb-6">{wordFor('page.rateLimitedLead')}</p>

        <Alert variant="warning" className="mb-8 text-left">
          <Clock className="h-5 w-5" />
          <AlertTitle>{wordFor('page.rateLimitTitle')}</AlertTitle>
          <AlertDescription>
            {wordFor('page.rateLimitBody')}
            <br />
            <br />
            <strong>{wordFor('page.rateLimitCommon')}</strong>
            <ul className="list-disc list-inside mt-2 space-y-1">
              <li>{wordFor('page.rateLimitLogin')}</li>
              <li>{wordFor('page.rateLimitOrders')}</li>
              <li>{wordFor('page.rateLimitCalls')}</li>
            </ul>
          </AlertDescription>
        </Alert>

        <div className="mb-8">
          {!canRetry ? (
            <div className="text-center">
              <div className="text-4xl font-mono font-bold text-orange-500 mb-2">{countdown}s</div>
              <p className="text-muted-foreground">{wordFor('page.waitBeforeRetry')}</p>
            </div>
          ) : (
            <p className="text-green-600 dark:text-green-400 font-medium">
              {wordFor('page.retryNow')}
            </p>
          )}
        </div>

        <div className="flex flex-wrap justify-center gap-4 mb-8">
          <Button
            variant={canRetry ? 'default' : 'outline'}
            onClick={handleRetry}
            disabled={!canRetry}
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${!canRetry ? 'animate-spin' : ''}`} />
            {canRetry ? wordFor('page.retrying') : wordFor('page.pleaseWait')}
          </Button>

          <Button variant="outline" asChild>
            <Link to="/">
              <Home className="h-4 w-4 mr-2" />
              {wordFor('page.backHome')}
            </Link>
          </Button>
        </div>

        <div className="text-sm text-muted-foreground">
          <p className="mb-2">
            <strong>{wordFor('page.rateTips')}</strong>
          </p>
          <ul className="list-disc list-inside text-left space-y-1">
            <li>{wordFor('page.rateTipSpace')}</li>
            <li>{wordFor('page.rateTipBatch')}</li>
            <li>{wordFor('page.rateTipCache')}</li>
          </ul>
        </div>
      </div>

      <style>{`
        @keyframes float {
          0% { transform: translateY(0px); }
          50% { transform: translateY(-10px); }
          100% { transform: translateY(0px); }
        }
        .animate-float {
          animation: float 3s ease-in-out infinite;
        }
      `}</style>
    </div>
  )
}
