"""Paper Heron hand-off (optional).

Every job alert that goes out is also queued at Paper Heron, which makes a tailored CV and
cover letter for it. Loft then shows both on the alert, behind its own sign-in.

Set LOFT_INTAKE_SECRET (the same value as in Paper Heron's and Loft's Vercel settings) to switch
it on. PAPER_HERON_URL overrides the default address. Without the secret nothing is sent.

Paper Heron's intake is idempotent on the pigeon fingerprint, so sending a job twice is harmless.
A job that couldn't be handed over (Paper Heron asleep, busy or not set up yet) waits in the
loft's notes (key "heron_waiting") and is tried again on the next run. The database is only
read for that when health.json says something is waiting, so this adds no extra wake-ups.

Logs show counts and status codes only, never titles or the secret: the Actions logs are public.
"""

import os
import re
import sys
import time

import requests

DEFAULT_URL = "https://paper-heron.vercel.app"
NOTE_KEY = "heron_waiting"
MAX_WAITING = 60          # jobs kept for a retry; the oldest go first
MAX_PER_RUN = 25          # hand-overs per run, so a backlog can't eat the 3-minute job limit
TIME_BUDGET = 45          # seconds for all hand-overs in one run
TIMEOUT = 12              # per request: Paper Heron and its database may be waking up
WAITING_AD_CHARS = 6000   # ad text kept per waiting job (the live hand-over sends up to 30,000)

_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def secret():
    s = (os.getenv("LOFT_INTAKE_SECRET") or "").strip()
    return s if len(s) >= 32 else None


def base_url():
    return (os.getenv("PAPER_HERON_URL") or DEFAULT_URL).strip().rstrip("/")


def one_line(text, limit):
    return re.sub(r"\s+", " ", _CONTROL.sub("", text or "")).strip()[:limit]


def payload(item, ad_text=""):
    """The intake body for one alert, or None when it can't be sent (no fingerprint or title)."""
    fp = item.get("_fp") or ""
    title = one_line(item.get("title"), 200)
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:-]{5,199}", fp) or len(title) < 2:
        return None
    body = {"fingerprint": fp, "title": title, "source": "loft"}
    org = one_line(item.get("org"), 200)
    if org:
        body["company"] = org
    link = (item.get("link") or "").strip()
    if re.match(r"https?://", link, re.I) and len(link) <= 2000:
        body["link"] = link
    text = _CONTROL.sub("", ad_text or "").replace("\r\n", "\n").replace("\r", "\n").strip()[:30000]
    if text:
        body["ad_text"] = text
    return body


def post(session, body, token):
    """One hand-over. Returns 'sent', 'drop' (Paper Heron refused this job for good) or the
    reason to stop and retry later: 'denied', 'closed', 'busy' or 'down'."""
    try:
        r = session.post(f"{base_url()}/api/intake/jobs", json=body, timeout=TIMEOUT,
                         headers={"Authorization": f"Bearer {token}", "Accept": "application/json"})
    except requests.RequestException as exc:
        print(f"heron: {type(exc).__name__}", file=sys.stderr)
        return "down"
    if r.status_code in (200, 201):
        return "sent"
    print(f"heron: HTTP {r.status_code}", file=sys.stderr)
    if r.status_code == 401:
        return "denied"      # the secret here doesn't match Paper Heron's
    if r.status_code == 503:
        try:
            if (r.json() or {}).get("error") == "intake_closed":
                return "closed"   # Paper Heron has no secret set yet
        except ValueError:
            pass
        return "down"
    if r.status_code == 429:
        return "busy"
    if r.status_code in (400, 413, 415, 422):
        return "drop"        # this job's data will never be accepted; keep the others moving
    return "down"


def hand_over(new, open_loft, waiting_before=0):
    """new: payloads for alerts sent this run. open_loft: returns a Loft or None.
    waiting_before: the count health.json had last run. Returns (state, waiting_now) where state
    is 'off', 'ok', 'denied', 'closed', 'busy' or 'down'."""
    token = secret()
    if not token:
        return "off", 0
    waiting, read_ok = [], not waiting_before
    if waiting_before:
        loft = open_loft()
        if loft:
            try:
                waiting = [w for w in (loft.note(NOTE_KEY) or []) if isinstance(w, dict) and w.get("fingerprint")]
                read_ok = True
            except Exception as exc:
                print(f"heron: waiting list not read ({type(exc).__name__})", file=sys.stderr)
            finally:
                loft.close()
    queue, seen = [], set()
    for body in waiting + list(new):
        if body and body["fingerprint"] not in seen:
            seen.add(body["fingerprint"])
            queue.append(body)
    if not queue:
        return "ok", 0

    state, sent, dropped, left = "ok", 0, 0, []
    started = time.monotonic()
    with requests.Session() as session:
        for i, body in enumerate(queue):
            if state != "ok" or i >= MAX_PER_RUN or time.monotonic() - started > TIME_BUDGET:
                left.append(body)
                continue
            result = post(session, body, token)
            if result == "sent":
                sent += 1
            elif result == "drop":
                dropped += 1
            else:
                state = result
                left.append(body)
    if state == "ok" and left:
        state = "busy"   # ran out of time or turns; the rest go next run

    left = left[-MAX_WAITING:]
    if not read_ok:
        # The old list couldn't be read, so leave it alone rather than overwrite it; try again next run.
        print(f"heron: {sent} handed over, {dropped} refused, list kept for next run ({state})")
        return state, max(waiting_before, len(left))
    if left or waiting:   # save the new list, or clear the old one
        keep = [{**b, "ad_text": b["ad_text"][:WAITING_AD_CHARS]} if b.get("ad_text") else b for b in left]
        loft = open_loft()
        if loft:
            try:
                loft.note(NOTE_KEY, keep)
            except Exception as exc:
                print(f"heron: waiting list not saved ({type(exc).__name__})", file=sys.stderr)
            finally:
                loft.close()
        else:
            # Without the loft the waiting list can't be kept; Loft's "Make CV" button covers these.
            left = []
    print(f"heron: {sent} handed over, {dropped} refused, {len(left)} waiting ({state})")
    return state, len(left)
