"""The head this server answers with, and the origin it answers as: the page that calls it is framed by the host and carries no origin of its own."""

from urllib.parse import urlsplit

SAFE = "'unsafe-inline' 'unsafe-eval' blob: data: https:"


def served_at(app, origin: str) -> None:
    """The page the host runs reaches this server for its calls only, and the browser holds it to that: what the page shows and
    runs stands in the one document the host serves, and every other file or call it names is this server's."""
    where = urlsplit(origin)
    site = f"{where.scheme}://{where.netloc}"

    app.config["SESSION_COOKIE_SAMESITE"] = "None"
    app.config["SESSION_COOKIE_SECURE"] = True
    app.config["WTF_CSRF_COOKIE_SAMESITE"] = "None"
    app.config["WTF_CSRF_COOKIE_SECURE"] = True

    def open_to_frame(app, response):
        response.headers.pop("X-Frame-Options", None)
        kept = [one for one in response.headers.get("Content-Security-Policy", "").split(";") if "frame-ancestors" not in one]
        response.headers["Content-Security-Policy"] = ";".join(
            [
                *kept,
                f"base-uri {site}",
                f"connect-src {site}",
                f"font-src {SAFE}",
                f"form-action {site}",
                "frame-ancestors *",
                f"img-src {SAFE}",
                f"media-src {SAFE}",
                f"script-src {SAFE}",
                f"style-src {SAFE}",
            ]
        ).strip()
        return response

    app.after_request(open_to_frame)
