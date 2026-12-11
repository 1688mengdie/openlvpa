import { wordFor } from '@/i18n/words'

export default function NotFound() {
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
          <span className="text-primary">404</span> - {wordFor('page.notFound')}
        </h1>

        <p className="text-xl text-muted-foreground mb-8">{wordFor('page.notFoundLead')}</p>

        <div className="flex flex-wrap justify-center gap-4 mb-8">
          <Button asChild>
            <Link to="/">
              <Home className="h-4 w-4 mr-2" />
              {wordFor('page.backHome')}
            </Link>
          </Button>

          <Button variant="outline" asChild>
            <Link to="/login">
              <LogIn className="h-4 w-4 mr-2" />
              {wordFor('page.login')}
            </Link>
          </Button>
        </div>

        <div className="relative my-8">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-background px-2 text-muted-foreground">{wordFor('page.quickLinks')}</span>
          </div>
        </div>

        <div className="flex flex-wrap justify-center gap-4">
          <Button variant="ghost" size="sm" asChild>
            <a href="https://docs.openalgo.in" target="_blank" rel="noopener noreferrer">
              <BookOpen className="h-4 w-4 mr-2" />
              {wordFor('page.documentation')}
            </a>
          </Button>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/faq">
              <HelpCircle className="h-4 w-4 mr-2" />
              {wordFor('page.faq')}
            </Link>
          </Button>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/download">
              <Download className="h-4 w-4 mr-2" />
              {wordFor('page.download')}
            </Link>
          </Button>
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
