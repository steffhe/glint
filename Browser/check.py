"""Smoke-test the published site under the same project subpath as GitHub Pages."""
import base64
from datetime import date, datetime, timedelta, timezone
import hashlib
import json
import math
import os
import re
import struct
import time
import wave
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import sync_playwright, expect, TimeoutError as Late

base = os.getenv("GLINT_URL", "http://127.0.0.1:8028/glint/")
Path("screens").mkdir(exist_ok=True)

# Chrome loops this file as its microphone: two seconds of quiet, then two of a voice-like buzz.
voice = Path("screens/voice.wav").resolve()
with wave.open(str(voice), "wb") as out:
    out.setparams((1, 2, 48000, 0, "NONE", ""))
    out.writeframes(b"".join(
        struct.pack("<h", 0 if i < 96000 else int(9000 * (.6 + .4 * math.sin(i / 1900)) *
                    sum(math.sin(2 * math.pi * 150 * k * i / 48000) / k for k in range(1, 6)) / 2))
        for i in range(192000)))


class FakeGemini:
    """Stands in for the voice server and Gemini Live, so checks need no key and send no audio."""

    def __init__(self, page):
        self.asked, self.heard, self.replies, self.connections, self.setup = [], 0, 0, 0, None
        self.loud = self.quiet = 0
        self.answers, self.mute, self.written = [], False, []
        self.notes, self.conversations = [], []
        self.searches, self.looked, self.pictures = [], [], []
        self.looks = []  # What was searched for on the web.
        self.linked, self.meeting, self.failed, self.passed = False, None, False, False
        self.shared, self.version = {}, 0
        self.spotify = None
        self.computer, self.sessions = False, []
        self.devices = []
        self.saves, self.saved = None, []  # Glint can save events once saves is "saved", or an error.
        self.serve(page)
        page.route_web_socket(lambda url: url.startswith("wss://generativelanguage.googleapis.com/"), self.connect)

    def serve(self, page):
        """Another page served by this one is another device of yours."""
        # The page itself may be fetched by its service worker, which only the context sees.
        page.context.route(re.compile(r"/glint/(\?.*)?$"), self.page)
        page.route("https://voice.test/", self.token)
        page.route("https://voice.test/events", self.events)
        page.route("https://voice.test/event", self.event)
        page.route("https://voice.test/github", self.github)
        page.route("https://voice.test/videos", self.videos)
        page.route("https://voice.test/memory", self.memory)
        page.route("https://voice.test/shared", self.share)
        page.route("https://voice.test/spotify", self.client)
        page.route("https://voice.test/search", self.search)
        page.route("https://voice.test/agents", self.agents)
        page.route("https://voice.test/push", self.push)

    def page(self, route):
        response = route.fetch()
        body, found = re.subn(r'name="glint-voice" content="[^"]*"',
                              'name="glint-voice" content="https://voice.test/"', response.text())
        assert found == 1
        route.fulfill(response=response, body=body)

    def token(self, route):
        cors = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type"}
        if route.request.method == "OPTIONS":
            return route.fulfill(status=204, headers=cors)
        ask = json.loads(route.request.post_data)
        self.asked.append(ask)
        if ask["passcode"] != "sparkle":
            return route.fulfill(status=401, headers=cors, json=dict(error="passcode"))
        route.fulfill(headers=cors, json=dict(token="auth_tokens/test", model="gemini-live-1" if ask.get("backup") else "gemini-4-live"))

    def search(self, route):
        cors = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type"}
        if route.request.method == "OPTIONS":
            return route.fulfill(status=204, headers=cors)
        ask = json.loads(route.request.post_data)
        assert ask["passcode"] == "sparkle"
        self.looks.append(ask["search"])
        if ask["search"] == "too many":
            return route.fulfill(status=503, headers=cors, json=dict(error="quota"))
        route.fulfill(headers=cors, json=dict(results=[dict(title=site, url=f"https://{site}/sport/{i}", text="Norge vant stafetten.")
                                                       for i, site in enumerate(["www.nrk.no", "vg.no", "www.nrk.no", "www.langrenn.com", "www.aftenposten.no"])]))

    def push(self, route):
        cors = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type"}
        if route.request.method == "OPTIONS":
            return route.fulfill(status=204, headers=cors)
        ask = json.loads(route.request.post_data)
        assert ask["passcode"] == "sparkle"
        if "subscription" in ask:
            assert ask["timeZone"]
            self.kinds, self.going, self.timer = ask["kinds"], ask["going"], ask["timer"]
            self.devices = [ask["subscription"]["endpoint"]]
        if "remove" in ask:
            self.devices.remove(ask["remove"])
        route.fulfill(headers=cors, json=dict(key="BAUG"))

    def events(self, route):
        cors = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type"}
        if route.request.method == "OPTIONS":
            return route.fulfill(status=204, headers=cors)
        ask = json.loads(route.request.post_data)
        assert ask["passcode"] == "sparkle"
        if not self.linked:
            return route.fulfill(status=404, headers=cors, json=dict(error="missing"))
        today = date.today()
        event = lambda uid, start, title, *more: "\r\n".join([
            "BEGIN:VEVENT", f"UID:{uid}", start, f"SUMMARY:{title}", *more, "END:VEVENT"])
        day = lambda ahead: (today + timedelta(ahead)).strftime("%Y%m%d")
        events = [event(1, f"DTSTART;VALUE=DATE:{day(0)}", "Julaften hos mormor og morfar på Nesodden"),
                  event(2, f"DTSTART:{day(1)}T100000", "Tannlege"),
                  event(3, f"DTSTART:{day(2)}T180000", "Trening", "RRULE:FREQ=DAILY;COUNT=5"),
                  ] if ask["calendar"] == "google" else [event(4, f"DTSTART:{day(1)}T120000", "Planning")]
        if self.meeting and ask["calendar"] == "outlook":
            events.append(event(5, f"DTSTART:{self.meeting:%Y%m%dT%H%M%SZ}", "Designmøte"))
        route.fulfill(headers=cors, content_type="text/calendar; charset=utf-8", body="\r\n".join(
            ["BEGIN:VCALENDAR", "VERSION:2.0", *events, "END:VCALENDAR"]))

    def event(self, route):
        cors = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type"}
        if route.request.method == "OPTIONS":
            return route.fulfill(status=204, headers=cors)
        ask = json.loads(route.request.post_data)
        assert ask["passcode"] == "sparkle"
        if not self.saves:
            return route.fulfill(status=404, headers=cors, json=dict(error="missing"))
        if "event" not in ask:
            return route.fulfill(headers=cors, json=dict(ready=True))
        self.saved.append(ask["event"])
        if self.saves != "saved":
            return route.fulfill(status=502, headers=cors, json=dict(error=self.saves))
        route.fulfill(headers=cors, json=dict(saved=True))

    def github(self, route):
        cors = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type"}
        if route.request.method == "OPTIONS":
            return route.fulfill(status=204, headers=cors)
        assert json.loads(route.request.post_data)["passcode"] == "sparkle"
        # The last three days have contributions, the one before has none, and today has none yet.
        counts = [i * 7 % 5 for i in range(360)] + [0, 3, 1, 6, 0]
        item = lambda repo, title, state: dict(repo=repo, title=title, state=state, url=f"https://github.com/steffhe/{repo}/{state}")
        route.fulfill(headers=cors, json=dict(
            login="steffhe",
            days=[dict(date=(date.today() - timedelta(len(counts) - 1 - i)).isoformat(), count=count, level=min(count, 4))
                  for i, count in enumerate(counts)],
            builds=[item("Glint", "Set all text in Barlow", "success" if self.passed else "failure" if self.failed else "running"), item("Capshots", "Tune the HUD spacing on small screens", "failure"),
                    item("a-repository-with-a-long-name", "Update", "success"),
                    item("Website", "New front page", "success"), item("Notes", "Fix typo", "cancelled")],
            pulls=[item("Capshots", "Add a replay camera", "review"), item("Glint", "Set all text in Barlow", "open")]))

    def memory(self, route):
        cors = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type"}
        if route.request.method == "OPTIONS":
            return route.fulfill(status=204, headers=cors)
        ask = json.loads(route.request.post_data)
        if ask["passcode"] != "sparkle":
            return route.fulfill(status=401, headers=cors, json=dict(error="passcode"))
        number, before = max([note["number"] for note in self.notes], default=0) + 1, len(self.notes)
        if "remember" in ask:
            self.notes.append(dict(number=number, kind="fact", text=ask["remember"], at=time.time() * 1000))
        elif "forget" in ask:
            self.notes = [] if ask["forget"] == "all" else [note for note in self.notes if note["number"] not in ask["forget"]]
        elif "conversation" in ask:
            self.conversations.append(ask)
        route.fulfill(headers=cors, json=dict(notes=self.notes, number=number, forgot=before - len(self.notes)))

    def agents(self, route):
        """The same as Server/agents.js, which has tests of its own."""
        cors = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type"}
        if route.request.method == "OPTIONS":
            return route.fulfill(status=204, headers=cors)
        ask = json.loads(route.request.post_data)
        if ask["passcode"] != "sparkle":
            return route.fulfill(status=401, headers=cors, json=dict(error="passcode"))
        self.sessions = [each for each in self.sessions if each["id"] != ask.get("clear")]
        route.fulfill(headers=cors, json=dict(linked=self.computer, now=time.time() * 1000, sessions=self.sessions))

    def session(self, id, tool, project, state, minutes=0):
        self.computer = True
        new = dict(id=id, tool=tool, project=project, state=state, since=(time.time() - 60 * minutes) * 1000)
        if any(each["id"] == id for each in self.sessions):
            self.sessions = [new if each["id"] == id else each for each in self.sessions]
        else:
            self.sessions.append(new)

    def share(self, route):
        """The same rules as in Server/shared.js, which has tests of its own."""
        cors = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type"}
        if route.request.method == "OPTIONS":
            return route.fulfill(status=204, headers=cors)
        ask = json.loads(route.request.post_data)
        assert ask["passcode"] == "sparkle"
        for change in ask.get("changes", []):
            if change["rev"] != self.shared.get(change["id"], {}).get("rev", 0):
                continue
            self.version += 1
            if change["value"] is None:
                del self.shared[change["id"]]
            else:
                self.shared[change["id"]] = {**change, "rev": self.version}
        route.fulfill(headers=cors, json=dict(store="test", version=self.version, kinds=ask["kinds"], items=list(self.shared.values())))

    def client(self, route):
        cors = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type"}
        if route.request.method == "OPTIONS":
            return route.fulfill(status=204, headers=cors)
        assert json.loads(route.request.post_data)["passcode"] == "sparkle"
        if not self.spotify:
            return route.fulfill(status=404, headers=cors, json=dict(error="missing"))
        route.fulfill(headers=cors, json=dict(app=self.spotify))

    def videos(self, route):
        cors = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type"}
        if route.request.method == "OPTIONS":
            return route.fulfill(status=204, headers=cors)
        ask = json.loads(route.request.post_data)
        assert ask["passcode"] == "sparkle"
        ago = lambda **time: (datetime.now(timezone.utc) - timedelta(**time)).isoformat()
        about = lambda i, **more: dict(video=f"video-{i:05}", name=f"Lava lamps & liquid shapes, part {i + 1}", channel="UC" + "a" * 22, by="Slow Things",
                                       seconds=754 + 60 * i, published=ago(days=3 * i, hours=2), **more)
        self.looked.append(ask)
        if "videos" in ask:
            return route.fulfill(headers=cors, json=dict(videos=[about(int(id[6:])) for id in ask["videos"] if id.startswith("video-")]))
        if "handle" in ask:
            return route.fulfill(headers=cors, json=dict(channels=[dict(channel="UC" + "b" * 22, name="Clockwork")] if ask["handle"] == "@clockwork" else []))
        if "channels" in ask:
            names = {"UC" + "a" * 22: "Slow Things", "UC" + "b" * 22: "Clockwork"}
            fresh = [dict(video=f"fresh-{i:05}", name=title, channel=id, by=names[id], seconds=seconds, published=ago(hours=5 + 30 * i))
                     for i, (id, title, seconds) in enumerate([("UC" + "b" * 22, "How a pendulum keeps time", 1325), ("UC" + "a" * 22, "One hour of falling rain", 3725),
                                                               ("UC" + "a" * 22, "Honey, very slowly", 412)]) if id in ask["channels"]]
            return route.fulfill(headers=cors, json=dict(videos=fresh, channels=[dict(channel=id, name=names[id]) for id in ask["channels"]]))
        # Settings only asks whether there is a key.
        if not ask["search"]:
            return route.fulfill(status=400, headers=cors, json=dict(error="search"))
        self.searches.append(ask["search"])
        if ask["search"] == "too many":
            return route.fulfill(status=503, headers=cors, json=dict(error="quota"))
        if ask["search"] == "lava & lamps":  # Long enough to see the star at work.
            route.request.frame.page.wait_for_function("star().shape !== shape0")
        found = [] if ask["search"] == "nothing" else [
            {**about(i), "name": f"Lava lamps &amp; liquid shapes, part {i + 1}"} for i in range(12)]
        route.fulfill(headers=cors, json=dict(videos=found))

    def connect(self, socket):
        assert "BidiGenerateContentConstrained?access_token=auth_tokens%2Ftest" in socket.url
        self.connections += 1
        self.socket = socket
        socket.on_message(self.receive)

    def send(self, **message):
        self.socket.send(json.dumps(message).encode())

    def receive(self, text):
        message = json.loads(text)
        if "setup" in message:
            self.setup = message["setup"]
            self.send(setupComplete={})
            self.send(sessionResumptionUpdate=dict(newHandle=f"handle-{self.connections}", resumable=True))
            return
        if "toolResponse" in message:
            self.answers += message["toolResponse"]["functionResponses"]
            return
        if "text" in message["realtimeInput"]:
            return self.written.append(message["realtimeInput"]["text"])
        if "video" in message["realtimeInput"]:
            assert message["realtimeInput"]["video"]["mimeType"] == "image/jpeg"
            return self.pictures.append((time.monotonic(), base64.b64decode(message["realtimeInput"]["video"]["data"])))
        audio = message["realtimeInput"]["audio"]
        assert audio["mimeType"] == "audio/pcm;rate=16000"
        data = base64.b64decode(audio["data"])
        assert len(data) == 2048
        samples = struct.unpack("<1024h", data)
        self.heard += 1
        if max(map(abs, samples)) > 1500:
            self.loud, self.quiet = self.loud + 1, 0
        elif self.loud:
            self.quiet += 1
        if self.loud > 8 and self.quiet == 14 and not self.mute:
            self.loud = 0
            self.replies += 1
            tone = struct.pack("<4800h", *(int(9000 * math.sin(i / 9) * math.sin(math.pi * i / 4800)) for i in range(4800)))
            part = dict(inlineData=dict(mimeType="audio/pcm;rate=24000", data=base64.b64encode(tone).decode()))
            self.send(toolCall=dict(functionCalls=[dict(id=f"call-{self.replies}", name="show_feeling", args=dict(feeling="loving"))]))
            self.send(serverContent=dict(outputTranscription=dict(text="Hei! ")))
            for _ in range(5):
                self.send(serverContent=dict(modelTurn=dict(parts=[part])))
            self.send(serverContent=dict(outputTranscription=dict(text="Jeg er Glint.")))
            self.send(serverContent=dict(turnComplete=True))


class FakeSpotify:
    """Stands in for Spotify's login and player, so checks need no account."""
    app = "0123456789abcdef0123456789abcdef"

    def __init__(self, page):
        self.calls, self.tokens, self.track, self.playing, self.fail = [], 0, 1, True, None
        self.page, self.asked = page, None
        self.shuffle, self.repeat, self.volume, self.started = False, "off", 40, None
        self.scope = "user-read-playback-state user-modify-playback-state"
        self.device, self.at, self.liked, self.waiting, self.episode, self.moved = "Kitchen", 60000, set(), [], False, None
        page.route("https://accounts.spotify.com/authorize?**", self.authorize)
        page.route("https://accounts.spotify.com/api/token", self.token)
        page.route("https://api.spotify.com/v1/me/player**", self.player)
        page.route("https://api.spotify.com/v1/me/player/**", self.player)
        page.route("https://api.spotify.com/v1/me/playlists?limit=20", self.playlists)
        page.route("https://api.spotify.com/v1/search?**", self.search)
        page.route("https://api.spotify.com/v1/shows/**", self.episodes)
        page.route("https://api.spotify.com/v1/me/library**", self.library)
        page.route("https://covers.test/**", lambda route: route.fulfill(content_type="image/svg+xml", body=
            '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><path fill="#d8573c" d="M0 0h300v300H0z"/><circle cx="150" cy="150" r="90" fill="#f6d9a8"/></svg>'))

    cors = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type",
            "Access-Control-Allow-Methods": "GET, PUT, POST, DELETE"}

    def authorize(self, route):
        ask = {key: value[0] for key, value in parse_qs(urlparse(route.request.url).query).items()}
        assert ask["client_id"] == self.app and ask["code_challenge_method"] == "S256"
        self.asked = ask
        # A real redirect would skip the routes above and load the page with the real voice server.
        back = f"{ask['redirect_uri']}?code=fake&state={ask['state']}"
        # Nobody logs in that fast. If the page goes away in the middle of the tap, Chrome can lose the tap,
        # and then every later tap on the page waits for it.
        self.page.wait_for_timeout(500)
        route.fulfill(content_type="text/html", body=f"<script>location.replace({json.dumps(back)})</script>")

    def token(self, route):
        sent = {key: value[0] for key, value in parse_qs(route.request.post_data).items()}
        if sent["grant_type"] == "authorization_code":
            digest = hashlib.sha256(sent["code_verifier"].encode()).digest()
            assert base64.urlsafe_b64encode(digest).decode().rstrip("=") == self.asked["code_challenge"]
            assert sent["redirect_uri"] == self.asked["redirect_uri"]
        else:
            assert sent["refresh_token"] == f"refresh-{self.tokens}", sent
            if self.fail == "expired":
                return route.fulfill(status=400, headers=self.cors, json=dict(error="invalid_grant"))
        self.tokens += 1
        route.fulfill(headers=self.cors, json=dict(access_token=f"access-{self.tokens}",
                                                   refresh_token=f"refresh-{self.tokens}", expires_in=3600,
                                                   scope=self.scope))

    def playlists(self, route):
        if route.request.method == "OPTIONS":
            return route.fulfill(status=204, headers=self.cors)
        assert "playlist-read-private" in self.scope
        names = ["Morning", "Focus", "A very long playlist name that needs two lines", "Fredag", "Julemusikk", "Gym"]
        route.fulfill(headers=self.cors, json=dict(items=[
            dict(name=name, uri=f"spotify:playlist:{i}", images=self.covers, items=dict(total=30)) for i, name in enumerate(names)]))

    def search(self, route):
        if route.request.method == "OPTIONS":
            return route.fulfill(status=204, headers=self.cors)
        query = parse_qs(urlparse(route.request.url).query)
        assert query["type"] == ["track,album,artist,playlist,show"] and query["limit"] == ["10"]
        self.searched = query["q"][0]
        none = self.searched == "nothing"
        names = [] if none else ["Take On Me", "A very long song title that never fits on a single line"] * 5
        a_ha = [dict(name="a-ha")]
        route.fulfill(headers=self.cors, json=dict(
            tracks=dict(items=[self.song(i, name) for i, name in enumerate(names)]),
            albums=dict(items=[] if none else [dict(name="Hunting High and Low", uri="spotify:album:high", artists=a_ha, images=self.covers)]),
            artists=dict(items=[] if none else [dict(name="a-ha", uri="spotify:artist:a-ha")]),
            # Spotify leaves holes in what it finds.
            playlists=dict(items=[] if none else [None, dict(name="Best of a-ha", uri="spotify:playlist:best", images=self.covers, owner=dict(display_name="Magne"))]),
            shows=dict(items=[] if none else [dict(name="Pop i 80-åra", uri="spotify:show:pop", id="pop", images=self.covers)])))

    covers = [dict(url=f"https://covers.test/{size}", width=size) for size in (640, 300, 64)]

    def song(self, i, name):
        return dict(name=name, uri=f"spotify:track:{i}", artists=[dict(name="a-ha")], album=dict(uri=f"spotify:album:{i}", images=self.covers))

    def episodes(self, route):
        if route.request.method == "OPTIONS":
            return route.fulfill(status=204, headers=self.cors)
        assert "/shows/pop/episodes?" in route.request.url
        route.fulfill(headers=self.cors, json=dict(items=[dict(name=f"Episode {i}", uri=f"spotify:episode:{i}") for i in (3, 2, 1)]))

    def library(self, route):
        method, url = route.request.method, urlparse(route.request.url)
        if method == "OPTIONS":
            return route.fulfill(status=204, headers=self.cors)
        assert "user-library-modify" in self.scope
        uri = parse_qs(url.query)["uris"][0]
        if method == "GET":
            return route.fulfill(headers=self.cors, json=[uri in self.liked])
        (self.liked.add if method == "PUT" else self.liked.discard)(uri)
        route.fulfill(status=200, headers=self.cors)

    def player(self, route):
        request = route.request
        if request.method == "OPTIONS":
            return route.fulfill(status=204, headers=self.cors)
        if request.headers["authorization"] != f"Bearer access-{self.tokens}" or self.fail == "expired":
            return route.fulfill(status=401, headers=self.cors)
        action, query = urlparse(request.url).path.split("/")[-1], parse_qs(urlparse(request.url).query)
        if action == "devices":
            return route.fulfill(headers=self.cors, json=dict(devices=[
                dict(id=name, name=name, is_active=name == self.device, is_restricted=False) for name in ("Kitchen", "Living room") if self.fail != "device"]))
        if request.method == "GET" and action == "queue":
            return route.fulfill(headers=self.cors, json=dict(queue=[self.song(uri.split(":")[-1], f"Queued {uri.split(':')[-1]}") for uri in self.waiting]
                                                              + [self.song(i, f"Spotify song {i}") for i in range(self.track + 1, self.track + 15)]))
        if request.method == "GET" and action == "recently-played":
            assert "user-read-recently-played" in self.scope
            return route.fulfill(headers=self.cors, json=dict(items=[dict(track=self.song(i, f"Heard {i}")) for i in (1, 2, 1, 3)]))
        if request.method == "GET":
            return route.fulfill(headers=self.cors, json=dict(
                shuffle_state=self.shuffle, repeat_state=self.repeat,
                device=dict(name=self.device, volume_percent=self.volume, supports_volume=True),
                is_playing=self.playing, progress_ms=self.at, actions=dict(disallows=dict(skipping_prev=True)),
                item=dict(name="An episode", uri="spotify:episode:9", type="episode", duration_ms=1800000, show=dict(name="Pop i 80-åra"),
                          images=[], external_urls=dict(spotify="https://open.spotify.com/episode/9")) if self.episode else
                     dict(name=f"Spotify song {self.track}", uri=f"spotify:track:{self.track}", type="track", duration_ms=180000,
                          artists=[dict(name="Ane"), dict(name="Bo")],
                          album=dict(images=self.covers),
                          external_urls=dict(spotify=f"https://open.spotify.com/track/{self.track}"))))
        self.calls.append(action)
        if self.fail == "device":
            return route.fulfill(status=404, headers=self.cors)
        if action in ("play", "pause"):
            self.playing = action == "play"
        self.track += action == "next"
        if action == "shuffle":
            self.shuffle = query["state"] == ["true"]
        if action == "repeat":
            self.repeat = query["state"][0]
        if action == "volume":
            self.volume = int(query["volume_percent"][0])
        if action == "seek":
            self.at = int(query["position_ms"][0])
        if action == "queue":
            self.waiting.append(query["uri"][0])
        if action == "player":
            self.moved = json.loads(request.post_data)
            self.device = self.moved["device_ids"][0]
        elif request.post_data:
            self.started = json.loads(request.post_data)
        route.fulfill(status=204, headers=self.cors)


def log_in(page, name, press, fake):
    fake.asked = None
    try:
        press("#music [value=connect]")
    except Late:
        # This tap leaves the page, and on GitHub it sometimes never reports back. It counts only if the login was opened.
        print(name, "tap on Connect Spotify never reported back, login opened:", bool(fake.asked), "at", page.url)
        if not fake.asked:
            raise


def spotify(page, name, press, gemini):
    fake = FakeSpotify(page)
    title, toggle, hint = (page.locator(at) for at in ("[data-player=title]", "[data-player=toggle]", "#hint"))
    press('#pages [aria-label="Music"]')
    press("[data-player=change]")
    expect(page.locator("[data-address]")).to_have_text(base)
    expect(page.locator("#music [data-setup]")).to_be_visible()  # Cloudflare has no Client ID yet.
    page.wait_for_timeout(900)
    page.screenshot(path=f"screens/{name}-spotify-setup.png")
    page.locator("#music [name=app]").fill("nonsense")
    press("#music [value=connect]")
    expect(page.locator("#music")).to_be_visible()
    page.locator("#music [name=app]").fill(fake.app)
    log_in(page, name, press, fake)
    expect(title).to_have_text("Spotify song 1", timeout=60000)
    assert page.url == base, page.url
    expect(page.locator('#pages [aria-label="Music"]')).to_have_attribute("aria-current", "true")
    expect(page.locator("[data-player=artist]")).to_have_text("Ane, Bo")
    expect(page.locator("[data-player=time]")).to_have_text(re.compile("^1:0. / 3:00$"))
    expect(page.locator("[data-player=cover]")).to_have_attribute("src", "https://covers.test/300")
    expect(page.locator("[data-player=link]")).to_have_attribute("href", "https://open.spotify.com/track/1")
    expect(page.locator("[data-player=back]")).to_be_disabled()
    page.wait_for_timeout(1500)
    page.screenshot(path=f"screens/{name}-spotify.png")
    press("[data-player=next]")
    expect(title).to_have_text("Spotify song 2")
    press("[data-player=toggle]")
    expect(toggle).to_have_attribute("aria-label", "Play")
    page.wait_for_timeout(900)  # The button changes before Spotify has answered.
    fake.fail = "device"
    press("[data-player=toggle]")
    expect(hint).to_contain_text("start a song first")
    fake.fail = None
    # An old token is replaced without a new login. Talking pauses the music.
    page.evaluate("""() => { const saved = JSON.parse(localStorage['glint-spotify']);
        localStorage['glint-spotify'] = JSON.stringify({ ...saved, until: 0 }); }""")
    press("[data-player=toggle]")
    expect(toggle).to_have_attribute("aria-label", "Pause")
    page.wait_for_timeout(900)
    assert fake.tokens == 2 and fake.playing, (fake.tokens, fake.calls)
    press("#talk")
    expect(page.locator("#talk")).to_have_text("End talk")
    page.wait_for_timeout(300)
    assert not fake.playing and fake.calls == ["next", "pause", "play", "play", "pause"], fake.calls
    press("#talk")
    expect(page.locator("#talk")).to_have_text("Talk")

    # Above the song: volume and order. A drag on the line's knob must not turn the page.
    touch = name != "desktop"
    press('#pages [aria-label="Music"]')
    page.wait_for_timeout(1200)
    swipe(page, 1, touch, vertical=True)
    level(page, 0)
    expect(page.locator("[data-player=device]")).to_have_text("Kitchen")
    line = page.locator("[data-player=volume]").bounding_box()
    (page.touchscreen.tap if touch else page.mouse.click)(line["x"] + 22 + (line["width"] - 44) * .75, line["y"] + 22)
    expect(page.locator("[data-player=volume]")).to_have_value(re.compile(r"0\.7[456]"))
    press("[data-player=shuffle]")
    press("[data-player=repeat]")
    # The sleep timer gives more time with each press, and pauses the music at the end.
    sleep = page.locator("[data-player=sleep]")
    press("[data-player=sleep]")
    expect(sleep).to_have_attribute("aria-label", "Sleep timer, 15 min left")
    expect(hint).to_have_text("The music pauses in 15 minutes")
    press("[data-player=sleep]")
    expect(sleep).to_have_text("30")
    expect(page.locator("[data-player=repeat]")).to_have_attribute("aria-label", "Repeat all")
    page.wait_for_timeout(1500)
    assert abs(fake.volume - 75) < 2 and fake.shuffle and fake.repeat == "context", (fake.volume, fake.shuffle, fake.repeat)
    page.screenshot(path=f"screens/{name}-volume.png")
    fake.playing = True
    page.evaluate("window.realNow = Date.now; Date.now = () => realNow() + 30 * 60000 + 1000")
    expect(sleep).to_have_attribute("aria-label", "Sleep timer", timeout=5000)
    assert not fake.playing and page.evaluate("localStorage['glint-sleep']") is None
    page.evaluate("Date.now = realNow")
    # The music moves to another device.
    press("[data-player=device]")
    there = page.locator("#devices li button")
    expect(there).to_have_text(["Kitchen", "Living room"])
    expect(there.first).to_have_attribute("aria-pressed", "true")
    page.wait_for_timeout(900)
    page.screenshot(path=f"screens/{name}-devices.png")
    press("#devices li button >> text=Living room")
    expect(page.locator("#devices")).to_be_hidden()
    page.wait_for_timeout(700)
    assert fake.moved == dict(device_ids=["Living room"]), fake.moved
    page.keyboard.press("ArrowDown")
    level(page, 1)
    # A tap on the line jumps there, and Spotify gets it once.
    line, sent = page.locator("[data-player=seek]").bounding_box(), fake.calls.count("seek")
    (page.touchscreen.tap if touch else page.mouse.click)(line["x"] + 15 + (line["width"] - 30) * .5, line["y"] + line["height"] / 2)
    expect(page.locator("[data-player=time]")).to_have_text(re.compile("^1:[23]. / 3:00$"))
    page.wait_for_timeout(900)
    assert abs(fake.at - 90000) < 2500 and fake.calls.count("seek") == sent + 1, fake.at
    # Podcasts jump 15 seconds instead.
    fake.episode, fake.at = True, 600000
    expect(title).to_have_text("An episode", timeout=12000)
    expect(page.locator(".cover")).to_be_hidden()
    press("[data-player=next]")
    expect(page.locator("[data-player=next]")).to_have_attribute("aria-label", "Forward 15 seconds")
    page.wait_for_timeout(900)
    assert abs(fake.at - 615000) < 11000 and fake.calls[-1] == "seek", (fake.at, fake.calls)
    page.screenshot(path=f"screens/{name}-episode.png")
    fake.episode, fake.at = False, 60000
    expect(title).to_have_text(re.compile("Spotify song"), timeout=12000)

    # Below it: playlists, once an older login has been extended.
    swipe(page, -1, touch, vertical=True)
    level(page, 2)
    fake.scope += " playlist-read-private user-library-read user-library-modify user-read-recently-played"
    press(".list button >> text=Allow playlists")
    expect(page.locator(".list")).to_have_count(2, timeout=60000)
    assert "playlist-read-private" in fake.asked["scope"]
    page.wait_for_timeout(1200)
    swipe(page, -1, touch, vertical=True)
    level(page, 2)
    page.screenshot(path=f"screens/{name}-playlists.png")
    # The other lists: what you heard lately, each song once, and what comes next.
    press(".list:not([inert]) nav >> text=Recent")
    expect(page.locator(".tile")).to_have_text([re.compile(f"^Heard {i}") for i in (1, 2, 3)])
    press(".list:not([inert]) nav >> text=Up next")
    expect(page.locator(".tile")).to_have_count(8)
    page.wait_for_timeout(900)
    page.screenshot(path=f"screens/{name}-queue.png")
    level(page, 2)
    now = fake.track
    press(".list:not([inert]) .tile:nth-child(2) button")
    level(page, 1)
    expect(title).to_have_text(f"Spotify song {now + 2}")
    # Like the song, and take it back.
    like, uri = page.locator("[data-player=like]"), f"spotify:track:{now + 2}"
    expect(like).to_be_enabled(timeout=12000)
    press("[data-player=like]")
    expect(hint).to_have_text("Added to Liked Songs")
    expect(like).to_have_attribute("aria-pressed", "true")
    assert uri in fake.liked, fake.liked
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-liked.png")
    press("[data-player=like]")
    expect(hint).to_have_text("Removed from Liked Songs")
    assert uri not in fake.liked
    swipe(page, -1, touch, vertical=True)
    level(page, 2)
    press(".list:not([inert]) nav >> text=Playlists")
    fake.shuffle = False
    press(".list button >> text=Focus")
    level(page, 1)
    expect(toggle).to_have_attribute("aria-label", "Pause")
    page.wait_for_timeout(700)
    assert fake.shuffle and fake.started["context_uri"] == "spotify:playlist:1", fake.started
    assert 0 <= fake.started["offset"]["position"] < 30
    # Type to find a song. The search bar stays put, and the playlists come back afterwards.
    find, songs = page.locator("#player .find input"), page.locator(".tile > :first-child")
    for text, count in (("nothing", 0), ("a-ha & friends", 10)):
        find.fill(text)
        page.keyboard.press("Enter")
        expect(songs).to_have_count(count)
        expect(page.locator(".list p")).to_have_text([] if count else ["Nothing found"])
        assert fake.searched == text
    level(page, 2)
    page.wait_for_function("[...document.querySelectorAll('#player .tile img')].filter(each => each.naturalWidth).length === 10")
    page.wait_for_timeout(1100)  # The rows have grown and settled.
    # Everything in the list stays inside the part you can see, and clear of the line above it.
    assert page.evaluate("""() => { const list = document.querySelector('#player .list:not([inert])'), box = each => each.getBoundingClientRect();
        const search = box(document.querySelector('#player .find')).bottom, end = box(document.querySelector('#widgets')).bottom;
        return box(list.querySelector('nav')).top >= search - 1 && [...list.querySelectorAll('.tile')].every(each => box(each).bottom <= end); }""")
    page.screenshot(path=f"screens/{name}-songs.png")
    # A song can wait in the queue. The others play as a whole, and a podcast shows its episodes.
    press(".list:not([inert]) .tile:first-child button:last-child")
    expect(hint).to_have_text("Added to the queue: Take On Me")
    assert fake.waiting == ["spotify:track:0"], fake.waiting
    press(".list:not([inert]) nav >> text=Podcasts")
    press(".tile button >> text=Pop i 80-åra")
    expect(songs).to_have_text(["Episode 3Pop i 80-åra", "Episode 2Pop i 80-åra", "Episode 1Pop i 80-åra"])
    page.wait_for_timeout(900)
    page.screenshot(path=f"screens/{name}-episodes.png")
    press(".list:not([inert]) nav >> text=Artists")
    page.wait_for_timeout(900)
    page.screenshot(path=f"screens/{name}-artists.png")  # This one has no picture.
    press(".list:not([inert]) nav >> text=Albums")
    press(".tile button >> text=Hunting High")
    level(page, 1)
    page.wait_for_timeout(700)
    assert fake.started == dict(context_uri="spotify:album:high"), fake.started
    swipe(page, -1, touch, vertical=True)
    level(page, 2)
    press(".list:not([inert]) nav >> text=Songs")
    still = find.bounding_box()
    swipe(page, -1, touch, vertical=True)
    level(page, 3)
    assert find.bounding_box() == still
    songs.nth(5).tap() if touch else songs.nth(5).click()
    level(page, 1)
    page.wait_for_timeout(700)
    assert fake.started == dict(context_uri="spotify:album:5", offset=dict(uri="spotify:track:5")), fake.started
    page.screenshot(path=f"screens/{name}-song.png")
    press("#player .find button")
    expect(songs).to_have_count(6)
    expect(find).to_have_value("")
    # The same from the keypad. An empty playlist key asks which one first.
    press('#pages [aria-label="Keys"]')
    page.wait_for_timeout(1200)
    keys = page.locator('[aria-label="Everyday keys"] .key')
    expect(keys.nth(6)).to_have_text("Pause")
    press('[aria-label="Everyday keys"] .key:nth-child(9)')
    page.locator("#key [name=list]").select_option("Focus")
    press("#key [value=save]")
    expect(keys.nth(8)).to_have_text("Focus")
    press('[aria-label="Everyday keys"] .key:nth-child(9)')
    page.wait_for_timeout(700)
    assert fake.started["context_uri"] == "spotify:playlist:1", fake.started
    # Focus can bring its own music, which pauses when the time is up.
    page.locator('[aria-label="Everyday keys"] .key:nth-child(2)').click(button="right")
    page.locator("#key [name=tune]").select_option("Morning")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-focus-music.png")
    press("#key [value=save]")
    press('[aria-label="Everyday keys"] .key:nth-child(2)')
    expect(page.locator("#night")).to_be_visible()
    page.wait_for_timeout(900)
    assert fake.started["context_uri"] == "spotify:playlist:0" and fake.playing, fake.started
    page.evaluate("window.realNow = Date.now; Date.now = () => realNow() + 30 * 60000")
    expect(page.locator("#night")).to_be_hidden(timeout=10000)
    page.evaluate("Date.now = realNow")
    page.wait_for_timeout(900)
    assert not fake.playing
    press('#pages [aria-label="Keys"]')
    page.wait_for_timeout(1200)
    press('[aria-label="Everyday keys"] .key:nth-child(7)')
    expect(keys.nth(6)).to_have_text("Pause")
    page.wait_for_timeout(700)
    press('[aria-label="Everyday keys"] .key:nth-child(7)')
    expect(keys.nth(6)).to_have_text("Play")
    page.wait_for_timeout(700)
    assert not fake.playing
    press("#talk")
    expect(page.locator("#talk")).to_have_text("End talk")
    page.wait_for_timeout(500)
    assert not fake.playing
    # Starting the music again ends the conversation, so the two never overlap.
    press('#pages [aria-label="Music"]')
    press("[data-player=toggle]")
    expect(page.locator("#talk")).to_have_text("Talk")
    fake.fail = "expired"
    expect(hint).to_contain_text("login has expired", timeout=12000)
    expect(page.locator("[data-player=connect]")).to_be_visible()
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-music-start.png")

    # A device that never had the Client ID gets it from Cloudflare, and only the login is left.
    fake.fail, gemini.spotify = None, fake.app
    page.evaluate("localStorage.removeItem('glint-spotify-app')")
    press("[data-player=connect]")
    expect(page.locator("#music [value=connect]")).to_be_enabled()
    expect(page.locator("#music [data-setup]")).to_be_hidden()
    page.wait_for_timeout(900)
    page.screenshot(path=f"screens/{name}-spotify-found.png")
    log_in(page, name, press, fake)
    expect(title).to_have_text(re.compile("Spotify song"), timeout=60000)
    press("[data-player=change]")
    press("#music [value=disconnect]")
    expect(page.locator("[data-player=connect]")).to_be_visible()


def swipe(page, direction, touch, vertical=False, start=None):
    """Drags across the visor. Phones get real touch events, so touch-action is tested too."""
    box = page.locator("#screen").bounding_box()
    if vertical:
        x, y = box["x"] + box["width"] * .5, box["y"] + box["height"] * (.5 - .3 * direction)
        steps = [(x + i, y + direction * box["height"] * .6 * i / 8) for i in range(9)]
    else:
        x, y = box["x"] + box["width"] * (start or .5 - .2 * direction), box["y"] + box["height"] * .5
        steps = [(x + direction * box["width"] * .4 * i / 8, y + i) for i in range(9)]
    if touch:
        client = page.context.new_cdp_session(page)
        # A slow machine takes longer to send them, but the finger is just as quick.
        began = time.time()
        send = lambda kind, after, *at: client.send("Input.dispatchTouchEvent", dict(
            type=kind, timestamp=began + after * .03, touchPoints=[dict(x=px, y=py) for px, py in at]))
        send("touchStart", 0, steps[0])
        for index, step in enumerate(steps[1:], 1):
            send("touchMove", index, step)
            page.wait_for_timeout(16)
        send("touchEnd", len(steps))
        client.detach()
    else:
        page.mouse.move(*steps[0])
        page.mouse.down()
        for step in steps[1:]:
            page.mouse.move(*step)
            page.wait_for_timeout(16)
        page.mouse.up()


def scrolling(page):
    """A notch of the wheel swipes up or down, and lists that scroll keep it for themselves."""
    def notch(way, x=.5):
        page.wait_for_timeout(200)
        box = page.locator("#stage").bounding_box()
        page.mouse.move(box["x"] + box["width"] * x, box["y"] + box["height"] * .5)
        page.mouse.wheel(0, 100 * way)

    press = page.locator("#pages button").nth
    press(1).click()
    level(page, 1, "clock")
    notch(1)
    level(page, 2, "clock")
    notch(-1)
    level(page, 1, "clock")
    notch(-1)
    level(page, 0, "clock")
    notch(-1)  # There is nothing further up.
    page.wait_for_timeout(700)
    level(page, 0, "clock")
    expect(press(1)).to_have_attribute("aria-current", "true")
    # On the face it opens the conversation, which scrolls by itself.
    press(0).click()
    page.wait_for_timeout(900)
    notch(1)
    writing = "document.body.classList.contains('writing')"
    page.wait_for_function(writing)
    page.wait_for_timeout(900)
    notch(1, .7)
    page.wait_for_timeout(300)
    assert page.evaluate(writing), "Scrolling in the conversation closed it"
    notch(-1, .15)
    page.wait_for_function("!" + writing)
    page.wait_for_timeout(900)


def follow(page):
    """Waits until the star rests on the dot of the open page."""
    page.wait_for_function("""() => { const dot = document.querySelector('#pages [aria-current=true]').getBoundingClientRect(), at = star();
        return Math.hypot(at.x - dot.x - dot.width / 2, at.y - dot.y - dot.height / 2) < 2; }""")


def level(page, index, widget="player"):
    """Waits until a page above or below the song or the clock has settled."""
    page.wait_for_function("""([i, widget]) => +document.querySelectorAll(`#${widget} .levels i`)[i]?.style.getPropertyValue('--near') === 1
        && !document.getElementById('screen').style.scale""", arg=[index, widget])


class FakeTravel:
    """Stands in for Entur and MET Norway."""

    def __init__(self, page):
        self.cors = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*"}
        self.asked, self.began, self.late, self.down = [], datetime.now(timezone.utc), 0, False
        page.route("https://api.entur.io/**", self.entur)
        page.route("https://api.met.no/**", self.weather)

    def entur(self, route):
        request = route.request
        if request.method == "OPTIONS":
            return route.fulfill(status=204, headers=self.cors)
        assert request.headers["et-client-name"] == "glint-companion"
        if "autocomplete" in request.url:
            number, stop = (59872, "Oslo S") if "q=oslo" in request.url else (58366, "Jernbanetorget")
            return route.fulfill(headers=self.cors, json=dict(features=[dict(
                properties=dict(id=f"NSR:StopPlace:{number}", names=dict(default=stop, display=f"{stop}, Oslo")),
                geometry=dict(coordinates=[10.75123, 59.91187]))]))
        query = json.loads(request.post_data)["query"]
        if self.down:
            return route.abort()
        self.asked.append(query)
        trains = "whiteListedModes: [rail]" in self.asked[-1]
        call = lambda minutes, line, mode, to, **more: dict(
            aimedDepartureTime=(self.began + timedelta(minutes=minutes)).isoformat(),
            expectedDepartureTime=(datetime.now(timezone.utc) + timedelta(minutes=minutes + self.late, seconds=20)).isoformat(),
            realtime=True, cancellation=False, destinationDisplay=dict(frontText=to),
            serviceJourney=dict(id=f"NSB:ServiceJourney:{line}", journeyPattern=dict(directionType="unknown" if mode == "rail" else "outbound"),
                                line=dict(id=f"RUT:Line:{line}", publicCode=line, transportMode=mode))) | more
        start = re.search(r'startTime: "([^"]+)"', query)
        chosen = lambda call: "whiteListed:" not in query or f'"{call["serviceJourney"]["line"]["id"]}"' in query
        route.fulfill(headers=self.cors, json=dict(data=dict(stopPlace=dict(estimatedCalls=[call for call in [
            call(0, "5", "metro", "Ringen via Majorstuen"), call(4, "17", "tram", "Grefsen"),
            call(6, "31", "bus", "Tonsenhagen", cancellation=True), call(95, "L2", "rail", "Ski", realtime=False),
            call(100, "B1", "water", "Nesoddtangen")]
            if (not trains or call["serviceJourney"]["line"]["transportMode"] == "rail") and chosen(call)
                and (not start or datetime.fromisoformat(call["expectedDepartureTime"]) >= datetime.fromisoformat(start[1].replace("Z", "+00:00")))]))))

    def weather(self, route):
        assert route.request.url.endswith("?lat=59.91&lon=10.75"), route.request.url
        start = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
        route.fulfill(headers=self.cors, json=dict(properties=dict(timeseries=[dict(
            time=(start + timedelta(hours=hour)).strftime("%Y-%m-%dT%H:%M:%SZ"),
            data=dict(instant=dict(details=dict(air_temperature=2.4 - hour)),
                      next_1_hours=dict(summary=dict(symbol_code="lightrainshowers_day"), details=dict(precipitation_amount=.4 if hour < 3 else 0))))
            for hour in range(30)])))


def fits(page, label):
    """All nine keys are on the stage, none covers another, and no name is wider than its key."""
    problem = page.evaluate("""label => { const stage = document.getElementById('stage').getBoundingClientRect();
        const keys = [...document.querySelectorAll(`[aria-label="${label}"] .key`)], boxes = keys.map(key => key.getBoundingClientRect());
        if (boxes.length !== 9) return 'count';
        for (const [i, a] of boxes.entries()) {
            if (a.top < stage.top || a.bottom > stage.bottom || a.left < 0 || a.right > innerWidth || a.width < 44 || a.height < 38) return `key ${i}`;
            if (boxes.some((b, j) => j > i && a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1)) return `${i} overlaps`;
            for (const part of keys[i].querySelectorAll('.face > *, .name')) {
                const box = part.getBoundingClientRect();
                if (box.width && (box.left < a.left - 1 || box.right > a.right + 1 || box.top < a.top - 1 || box.bottom > a.bottom + 1)) return `${i} ${part.textContent}`;
            }
        } }""", label)
    assert not problem, problem


def keypad(page, name, press, touch, at):
    """The everyday keys, and your own links on the last layout. The developer keys wait for GitHub."""
    everyday, links = page.locator('[aria-label="Everyday keys"] .key'), page.locator('[aria-label="Links keys"] .key')
    key = lambda number, layout="Everyday": f'[aria-label="{layout} keys"] .key:nth-child({number})'
    page.evaluate("() => { window.opened = []; window.open = url => { opened.push(url); }; }")
    expect(everyday.nth(3)).to_contain_text("L2 Ski")
    expect(everyday.nth(4)).to_contain_text("Rain")
    expect(everyday.nth(5)).to_contain_text("Julaften")
    page.wait_for_timeout(500)
    fits(page, "Everyday keys")
    page.screenshot(path=f"screens/{name}-keys-everyday.png")
    # Focus runs on the timer, and starts with the night clock.
    before = page.locator("#timer .drop span").text_content()
    everyday.nth(1).click(button="right")
    expect(page.locator("#key [name=url]")).to_be_hidden()
    page.locator("#key [name=minutes]").fill("30")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-key-dialog.png")
    press("#key [value=save]")
    expect(everyday.nth(1)).to_have_text("Focus 30 min")
    press(key(2))
    expect(page.locator("#night")).to_be_visible()
    expect(page.locator("#left")).to_have_text("30 min left")
    press("#touch")
    expect(page.locator("#night")).to_be_hidden()
    press('#pages [aria-label="Keys"]')
    at(6)
    expect(everyday.nth(1)).to_have_attribute("aria-pressed", "true")
    expect(everyday.nth(1)).to_contain_text("29:")
    expect(everyday.nth(0)).to_have_text("Timer")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-keys-focus.png")
    press(key(2))
    expect(everyday.nth(1)).to_have_text("Focus 30 min")
    expect(page.locator("#timer .drop span")).to_have_text(before)
    # A key that needs something else opens it.
    press(key(4))
    at(2)
    level(page, 0, "today")
    press('#pages [aria-label="Keys"]')
    at(6)

    for index in (1, 2, 3):
        swipe(page, -1, touch, vertical=True)
        level(page, index, "keypad")
    # Starting a swipe on a key must not press it.
    swipe(page, 1, touch)
    at(5)
    swipe(page, -1, touch)
    at(6)
    assert page.evaluate("opened.length") == 0
    for _ in range(3):
        page.keyboard.press("ArrowDown")
    level(page, 3, "keypad")
    press(key(6, "Links"))
    form = page.locator("#key")
    form.locator("[name=name]").fill("Verdens Gang, nyheter hele dagen")
    form.locator("[name=url]").fill("javascript:alert(1)")
    press("#key [value=save]")
    expect(form).to_be_visible()
    form.locator("[name=url]").fill("vg.no")
    press("#key [value=save]")
    expect(links.nth(5)).to_contain_text("Verdens Gang, nyheter hele dagen")
    page.wait_for_timeout(500)
    fits(page, "Links keys")
    page.screenshot(path=f"screens/{name}-keys-links.png")
    press(key(6, "Links"))
    assert page.evaluate("opened") == ["https://vg.no/"]
    links.nth(5).click(button="right")
    press("#key [value=remove]")
    expect(links.nth(5)).to_have_attribute("aria-label", "Add a key")


def coding(page, name, press, gemini):
    """The sessions on your computer, and Glint telling you when one needs you."""
    notice, status = page.locator("#notice button"), page.locator("#status")
    keys = page.locator('[aria-label="AI coding keys"] .key')
    key = lambda number: f'[aria-label="AI coding keys"] .key:nth-child({number})'
    press('#pages [aria-label="Keys"]')
    expect(page.locator("#pages [aria-current=true]")).to_have_attribute("aria-label", "Keys")
    for _ in range(2):
        page.keyboard.press("ArrowDown")
    level(page, 2, "keypad")
    expect(keys.nth(0)).to_have_text("Claude")
    fits(page, "AI coding keys")
    press(key(9))
    dialog = page.locator("#connect-agents")
    expect(dialog.locator("code").first).to_contain_text("/glint/glint-helper.mjs')")
    expect(dialog.locator("[name=passcode]")).to_have_value("sparkle")
    page.wait_for_timeout(800)
    page.screenshot(path=f"screens/{name}-agents-setup.png")
    gemini.session("a", "claude", "Glint", "working", 3)
    gemini.session("b", "codex", "Capshots", "done", 2)
    gemini.session("c", "copilot", "a-repository-with-a-long-name", "working")
    gemini.session("d", "claude", "Glint", "working")
    press("#connect-agents .primary")
    expect(keys.nth(0)).to_have_attribute("aria-label", "Claude · Glint, working")
    expect(keys.nth(1)).to_have_attribute("data-state", "done")
    expect(keys.nth(3)).to_have_text("Claude · Glint 2")
    expect(keys.nth(4)).to_have_attribute("aria-label", "No session")
    press(key(1))
    expect(page.locator("#hint")).to_have_text("Claude has been working in Glint for 3 min")
    # A finished one is put away.
    press(key(2))
    expect(keys.nth(1)).to_contain_text("a-repository")
    expect(keys.nth(3)).to_have_attribute("aria-label", "No session")
    # One that needs you stands out, and Glint says so if it goes on.
    press('#pages [aria-label="Glint"]')
    page.wait_for_timeout(8200)
    gemini.session("a", "claude", "Glint", "waiting")
    expect(notice).to_have_text("Claude needs youGlint", timeout=25000)
    expect(status).to_have_text("Surprised")
    page.wait_for_timeout(1500)
    page.screenshot(path=f"screens/{name}-alert-agent.png")
    press("#notice button")
    expect(notice).to_be_hidden()
    level(page, 2, "keypad")
    expect(keys.nth(0)).to_have_attribute("aria-label", "Claude · Glint, needs you")
    expect(keys.nth(8)).to_have_text("1Needs you")
    gemini.session("b", "codex", "Capshots", "done")
    expect(keys.nth(3)).to_have_attribute("data-state", "done", timeout=10000)
    fits(page, "AI coding keys")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-keys-coding.png")
    # You answered, and a little later it is done.
    gemini.session("a", "claude", "Glint", "working", 2)
    expect(keys.nth(0)).to_have_attribute("data-state", "working", timeout=10000)
    gemini.session("a", "claude", "Glint", "done")
    expect(page.locator("#hint")).to_have_text("Claude is done · Glint", timeout=10000)
    gemini.sessions = []
    press('#pages [aria-label="Glint"]')


def views(page, name, press, touch, at):
    """The timer above the clock, Today with its departures, and night mode."""
    travel = FakeTravel(page)
    for _ in range(3):
        page.keyboard.press("ArrowUp")
    level(page, 0, "clock")
    drop, text = page.locator("#timer .drop"), page.locator("#timer .drop span")
    expect(text).to_have_text("5:00")
    press('[aria-label="Longer"]')
    expect(text).to_have_text("6:00")
    for _ in range(9):
        press('[aria-label="Shorter"]')
    expect(text).to_have_text("1:00")
    press("#timer .drop")
    expect(text).to_have_text("0:58", timeout=4000)
    press('[aria-label="One more minute"]')
    expect(text).to_have_text(re.compile("1:5"))
    press("#timer .drop")
    expect(drop).to_have_attribute("aria-label", "Start timer")
    page.wait_for_timeout(600)
    page.screenshot(path=f"screens/{name}-timer.png")
    press("#timer .drop")
    # Nearly a minute later, wherever you are, Glint tells you.
    page.evaluate("() => { const now = Date.now; Date.now = () => now() + 119000; }")
    expect(page.locator("#status")).to_have_text("Surprised")
    expect(page.locator("#hint")).to_have_text("Time’s up!")
    at(0)
    expect(page.locator("#status")).to_have_text("Happy", timeout=6000)
    page.evaluate("() => { const now = Date.now; Date.now = () => now() - 119000; }")

    press("#dim")
    expect(page.locator("#night")).to_be_visible()
    expect(page.locator("header")).to_be_hidden()
    page.wait_for_timeout(1300)
    page.screenshot(path=f"screens/{name}-night.png")
    swipe(page, -1, touch)
    at(0)
    if page.locator("#night").is_visible():
        press("#touch")
    expect(page.locator("#night")).to_be_hidden()
    expect(page.locator("header")).to_be_visible()

    press('#pages [aria-label="Today"]')
    at(2)
    expect(page.locator(".upcoming")).to_contain_text("Julaften")
    page.wait_for_timeout(500)
    page.screenshot(path=f"screens/{name}-today-start.png")
    # Trains have a station of their own, above Today.
    swipe(page, 1, touch, vertical=True)
    level(page, 0, "today")
    press("[aria-label=Trains] .stop")
    expect(page.locator("#stops h2")).to_have_text("Your train station")
    page.locator("#stops input").press_sequentially("oslo")
    press(".results button")
    trains = page.locator("[aria-label=Trains] .call")
    expect(trains).to_have_count(1)
    expect(trains).to_have_text(re.compile(r"^L2Ski\d\d:\d\d$"))
    page.wait_for_timeout(400)
    page.screenshot(path=f"screens/{name}-trains.png")
    swipe(page, -1, touch, vertical=True)
    level(page, 1, "today")
    expect(page.locator(".sky")).to_contain_text("Choose your stop")
    press(".sky")
    page.locator("#stops input").press_sequentially("jernb")
    page.wait_for_selector(".results button")
    page.screenshot(path=f"screens/{name}-stop.png")
    press(".results button")
    expect(page.locator(".sky")).to_contain_text("2°Rain")
    for item in ("Kjøpe julegaver til mamma og pappa", "Ringe Ola", "Vanne plantene", "Pakke"):
        if item.startswith("Kj"):
            press(".todos .add")
        # It stays open for the next one.
        page.locator("#todo input").fill(item)
        page.keyboard.press("Enter")
        expect(page.locator("#todo input")).to_have_value("")
    press("#todo [value=cancel]")
    expect(page.locator(".todos .add")).to_contain_text("1 more")
    # The button shows all of them, and one can be ticked off there too.
    press(".todos .add")
    every = page.locator("#todo .todos [aria-pressed]")
    expect(every).to_have_count(4)
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-todos.png")
    press("#todo .todos button >> text=Pakke")
    expect(every.nth(3)).to_have_attribute("aria-pressed", "true")
    press("#todo .todos button >> text=Pakke")
    expect(every.nth(3)).to_have_attribute("aria-pressed", "false")
    # The pencil changes one, and what you had begun to write comes back.
    field = page.locator("#todo input")
    field.fill("Bake")
    press("#todo .row:has-text('Vanne') .pen")
    expect(field).to_have_value("Vanne plantene")
    field.fill("Vanne alle plantene")
    page.evaluate("() => { window.room = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); }; }")
    press("#todo [value=add]")
    assert "couldn’t save" in field.evaluate("e => e.validationMessage")
    expect(every.nth(2)).to_have_text("Vanne plantene")
    page.evaluate("() => { Storage.prototype.setItem = window.room; }")
    press("#todo [value=add]")
    expect(every.nth(2)).to_have_text("Vanne alle plantene")
    expect(field).to_have_value("Bake")
    field.fill("")
    # A removed one can come back to its place, also after the dialog has closed.
    press("#todo .row:has-text('Kjøpe') .pen")
    press("#todo [value=remove]")
    expect(every).to_have_count(3)
    expect(page.locator("#todo #undo")).to_be_visible()
    page.wait_for_timeout(600)
    page.screenshot(path=f"screens/{name}-todo-removed.png")
    press("#todo [value=cancel]")
    expect(page.locator("#todo")).to_be_hidden()
    press("#undo button")
    expect(page.locator("#undo")).to_be_hidden()
    expect(page.locator("#overview .todos button").first).to_contain_text("Kjøpe")
    press(".todos .add")
    press("#todo [value=cancel]")
    expect(page.locator("#todo")).to_be_hidden()
    press("#overview .todos button >> text=Ringe Ola")
    page.wait_for_function("star().burst")
    page.wait_for_timeout(300)
    page.screenshot(path=f"screens/{name}-today.png")
    # The next twelve hours, and all of it is large enough to read and stays on the stage.
    hours = page.locator(".hours li")
    expect(hours).to_have_count(12)
    expect(hours.nth(0)).to_have_text(re.compile(r"^\d\d:00\s*1°0[.,]4 mm$"))
    expect(hours.nth(3)).to_have_text(re.compile(r"^\d\d:00\s*−2°$"))
    expect(hours.nth(11)).to_be_visible()
    problem = page.evaluate("""() => { const stage = document.getElementById('stage').getBoundingClientRect(), dots = document.querySelector('#today .levels').getBoundingClientRect();
        for (const each of document.querySelectorAll('#overview :is(button, li, span, b, small)')) {
            const box = each.getBoundingClientRect(), name = `${each.className} ${each.textContent}`;
            if (!box.width || !each.textContent) continue;
            if (box.top < stage.top || box.bottom > stage.bottom || box.left < 0 || box.right > dots.left) return `${name} is outside`;
            if (parseFloat(getComputedStyle(each).fontSize) < (each.closest('.hours') ? 11.5 : 13)) return `${name} is small`;
        } }""")
    assert not problem, problem
    expect(page.locator("#overview .todos")).to_contain_text("Pakke", timeout=5000)
    expect(page.locator("#overview .todos")).not_to_contain_text("Ringe Ola")
    swipe(page, -1, touch, vertical=True)
    level(page, 2, "today")
    calls = page.locator("[aria-label=Departures] .call")
    expect(calls).to_have_count(5)
    expect(calls.nth(0)).to_have_text("5Ringen via MajorstuenNow")
    expect(calls.nth(1)).to_have_text("17Grefsen4 min")
    expect(calls.nth(2)).to_contain_text("Cancelled")
    assert '"NSR:StopPlace:58366"' in travel.asked[-1] and "rail" not in travel.asked[-1]
    page.wait_for_timeout(400)
    page.screenshot(path=f"screens/{name}-departures.png")
    # Choosing either station leaves the other alone. Both pages with departures follow the same stop.
    title = page.locator("[aria-label=Trains] .stop")
    expect(title).to_have_text("Trains · Oslo S")
    expect(page.locator("[aria-label=Departures] .stop")).to_have_text(["Departures · Jernbanetorget"] * 2)
    # The lines you take, and what you can't reach in time is left out.
    press(".board:not([inert]) .stop")
    ways = page.locator("#lines-here .ways label")
    expect(ways).to_have_count(5)
    press("#lines-here .ways label >> text=Grefsen")
    press("#lines-here .ways label >> text=Nesoddtangen")
    page.wait_for_timeout(500)
    page.screenshot(path=f"screens/{name}-lines.png")
    press("#lines-here [value=save]")
    expect(calls).to_have_count(2)
    expect(calls.nth(0)).to_have_text("17Grefsen4 min")
    press(".board:not([inert]) .stop")
    expect(ways.nth(0)).to_be_visible()
    expect(page.locator("#lines-here .ways :checked")).to_have_count(2)
    page.locator("#lines-here [type=number]").fill("12")
    press("#lines-here [value=save]")
    expect(calls).to_have_count(1)
    expect(calls).to_contain_text("Nesoddtangen")
    expect(page.locator("[aria-label=Departures] .stop")).to_have_text("In 12+ min · Jernbanetorget")
    assert page.locator("[aria-label=Departures] .stop").evaluate("e => e.scrollWidth <= e.clientWidth")
    # Without an answer, it doesn't look as if it is still asking.
    travel.down = True
    press(".board:not([inert]) .stop")
    expect(page.locator("#lines-here .ways")).to_contain_text("Couldn’t reach Entur")
    press("#lines-here [value=save]")
    expect(page.locator("[aria-label=Departures] p")).to_have_text("Couldn’t reach Entur right now")
    travel.down = False
    press(".board:not([inert]) .stop")
    expect(ways).to_have_count(5)
    page.locator("#lines-here [type=number]").fill("")
    press("#lines-here .ways label >> text=Grefsen")
    press("#lines-here .ways label >> text=Nesoddtangen")
    press("#lines-here [value=save]")
    expect(calls).to_have_count(5)
    press(".board:not([inert]) .stop")
    press("#lines-here [value=another]")
    page.locator("#stops input").press_sequentially("oslo")
    press(".results button >> text=Oslo S")
    expect(page.locator("[aria-label=Departures] .stop").first).to_have_text("Departures · Oslo S")
    page.keyboard.press("ArrowUp")
    page.keyboard.press("ArrowUp")
    level(page, 0, "today")
    press("[aria-label=Trains] .stop")
    press("#lines-here [value=another]")
    page.locator("#stops input").press_sequentially("jernb")
    press(".results button >> text=Jernbanetorget")
    expect(title).to_have_text("Trains · Jernbanetorget")
    expect(page.locator("[aria-label=Departures] .stop").first).to_have_text("Departures · Oslo S")


def planning(page, name, press, gemini):
    """A new event opens filled in in the calendar you choose, which here is only an address."""
    page.evaluate("window.opened = []; window.realOpen = window.open; window.open = url => { opened.push(url); return null; }; null")
    form, day = page.locator("#plan"), date.today() + timedelta(9)
    field = lambda what: form.locator(f"[name={what}]")
    opened = lambda: parse_qs(urlparse(page.evaluate("opened.at(-1)")).query)
    press(".agenda:not([inert]) .head button")
    expect(field("date")).to_have_value(date.today().isoformat())
    press("#plan [value=google]")
    expect(form).to_be_visible()  # It has no title yet.
    field("title").fill("Middag & kino")
    field("date").fill(day.isoformat())
    field("time").fill("fire")
    press("#plan [value=google]")
    assert field("time").evaluate("e => e.validationMessage") == "Write the time like 16:00."
    field("end").fill("20:30")
    field("time").fill("19")
    field("end").focus()
    field("end").fill("0100")
    field("place").fill("Storgata 1, Oslo")
    page.wait_for_timeout(700)
    assert form.evaluate("e => e.scrollWidth <= e.clientWidth")
    page.screenshot(path=f"screens/{name}-new-event.png")
    press("#plan [value=google]")
    expect(form).to_be_hidden()
    expect(page.locator("#hint")).to_contain_text("Press Save in Google Calendar")
    link = opened()
    assert link["text"] == ["Middag & kino"] and link["location"] == ["Storgata 1, Oslo"], link
    # In UTC, whatever the time zone of the device.
    utc = page.evaluate("day => [new Date(`${day}T19:00`), new Date(new Date(`${day}T19:00`).setHours(25))].map(each => each.toISOString().replace(/[-:]|\\.\\d+/g, '')).join('/')", day.isoformat())
    assert link["dates"] == [utc], (link, utc)
    # A whole day has no times, and Google counts up to the next.
    press(".agenda:not([inert]) .head button")
    field("title").fill("Hyttetur")
    field("date").fill(day.isoformat())
    field("whole").check()
    expect(field("time")).to_be_hidden()
    field("last").fill((day + timedelta(2)).isoformat())
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-new-event-days.png")
    press("#plan [value=google]")
    assert opened()["dates"] == [f"{day:%Y%m%d}/{day + timedelta(3):%Y%m%d}"], opened()
    press(".agenda:not([inert]) .head button")
    expect(field("time")).to_be_visible()
    press("#plan [value=cancel]")
    expect(form).to_be_hidden()
    assert page.evaluate("opened.length") == 2, page.evaluate("opened")
    # With your own script at Google, one tap saves it. If that fails, the button opens Google Calendar instead.
    gemini.saves = "unsure"
    press(".agenda:not([inert]) .head button")
    expect(page.locator("#plan [value=google]")).to_have_text("Save")
    field("title").fill("Kaffe med Ola")
    field("date").fill(date.today().isoformat())
    field("time").fill("23:00")
    field("end").focus()
    field("end").fill("23:58")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-save-event.png")
    press("#plan [value=google]")
    expect(page.locator("#plan .bad")).to_contain_text("may or may not be saved")
    page.screenshot(path=f"screens/{name}-save-event-failed.png")
    assert [gemini.saved[-1][what] for what in ("title", "allDay")] == ["Kaffe med Ola", False] and gemini.saved[-1]["end"][14:16] == "58", gemini.saved
    press("#plan [value=google]")
    expect(form).to_be_hidden()
    assert page.evaluate("opened.length") == 3 and opened()["text"] == ["Kaffe med Ola"]
    page.evaluate("window.open = realOpen; null")


def lost_tap(page, press):
    """A finger that taps presses the button once, whether Chrome sends the click or forgets it."""
    motion = page.locator("#motion")
    finger = """button => {
        const box = button.getBoundingClientRect(), at = { bubbles: true, isPrimary: true, pointerId: 77, pointerType: 'touch', clientX: box.x + 9, clientY: box.y + 9 };
        for (const kind of ['pointerdown', 'pointerup']) button.dispatchEvent(new PointerEvent(kind, at));
    }"""
    for pressed in ("false", "true"):
        motion.evaluate(finger)
        expect(motion).to_have_attribute("aria-pressed", pressed)
    for pressed in ("false", "true"):
        press("#motion")
        page.wait_for_timeout(300)
        expect(motion).to_have_attribute("aria-pressed", pressed)
    page.evaluate("caught.length = 0")


def chess(page, name, press, touch):
    """A game against Glint: by tapping, by dragging, and to the end."""
    line, squares = page.locator("#chess p"), "#chess .squares"
    square = lambda at: page.locator(f"{squares} [aria-label^={at}]")
    tap = lambda at: press(f"{squares} [aria-label^={at}]")
    def seat():
        """How far the face is from its seat, and how much smaller than its own page."""
        return page.evaluate("""() => { const middle = each => { const box = each.getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2, box.width]; };
            const [x, y, width] = middle(document.getElementById('visor')), [a, b] = middle(document.querySelector('#chess .seat'));
            return [Math.hypot(x - a, y - b), width / document.getElementById('screen').clientWidth]; }""")
    def seed(played, side):
        """Goes on from these moves, as if another tab had played them."""
        page.evaluate("""([played, side]) => { localStorage['glint-chess'] = JSON.stringify({ level: 0, side, played: played.split(' ') });
            dispatchEvent(new StorageEvent('storage', { key: 'glint-chess' })); }""", [played, side])
    expect(line).to_have_text("Your turn")
    expect(page.locator("#chess .undo")).to_be_disabled()
    page.wait_for_timeout(900)
    away, size = seat()
    assert away < 2 and size < .8, (away, size)
    assert page.evaluate("""() => { const stage = document.getElementById('stage').getBoundingClientRect();
        return [...document.querySelectorAll('#chess > *')].every(each => { const box = each.getBoundingClientRect();
            return box.top >= stage.top - 1 && box.bottom <= stage.bottom + 1 && box.left >= 0 && box.right <= innerWidth; }); }""")
    # Neither an empty square nor one of Glint's pieces can be picked up.
    tap("e5")
    tap("e7")
    expect(page.locator(f"{squares} .chosen")).to_have_count(0)
    tap("g1")
    expect(page.locator(f"{squares} .target")).to_have_count(2)
    page.wait_for_timeout(500)
    page.screenshot(path=f"screens/{name}-chess.png")
    tap("e2")
    tap("e4")
    expect(line).to_have_text(re.compile("^Glint: "), timeout=15000)
    expect(square("e4")).to_have_attribute("aria-label", "e4, white pawn")
    # The star lands on the square that Glint moved to.
    page.wait_for_function("""() => { const at = star(), to = document.querySelector('#chess p').textContent.slice(-2);
        const box = document.querySelector(`#chess [aria-label^=${to}]`).getBoundingClientRect();
        return at.x > box.left && at.x < box.right && at.y > box.top && at.y < box.bottom; }""")
    page.screenshot(path=f"screens/{name}-chess-answer.png")
    assert page.evaluate("JSON.parse(localStorage['glint-chess']).played.length") == 2
    # Dragging a piece moves it, not the pages.
    a, b = (square(at).bounding_box() for at in ("g1", "f3"))
    path = [(a["x"] + a["width"] / 2 + (b["x"] - a["x"]) * i / 6, a["y"] + a["height"] / 2 + (b["y"] - a["y"]) * i / 6) for i in range(7)]
    if touch:
        client = page.context.new_cdp_session(page)
        send = lambda kind, *at: client.send("Input.dispatchTouchEvent", dict(type=kind, touchPoints=[dict(x=x, y=y) for x, y in at]))
        send("touchStart", path[0])
        for at in path[1:]:
            send("touchMove", at)
        send("touchEnd")
        client.detach()
    else:
        page.mouse.move(*path[0])
        page.mouse.down()
        for at in path[1:]:
            page.mouse.move(*at)
        page.mouse.up()
    expect(square("f3")).to_have_attribute("aria-label", "f3, white knight")
    press("#chess .undo")
    expect(square("g1")).to_have_attribute("aria-label", "g1, white knight")
    # Tapping Glint gives a hint: the star hops between the piece and its square.
    press("#chess .seat")
    expect(line).to_have_text(re.compile("^Try "), timeout=15000)
    expect(page.locator(f"{squares} .chosen")).to_have_count(1)
    expect(page.locator(f"{squares} .advised.target")).to_have_count(1)
    page.wait_for_function("""() => { const at = star(), box = document.querySelector('#chess .advised').getBoundingClientRect();
        return at.x > box.left && at.x < box.right && at.y > box.top && at.y < box.bottom; }""")
    page.screenshot(path=f"screens/{name}-chess-hint.png")
    press("#chess .undo")
    expect(line).to_have_text("Your turn")
    page.wait_for_timeout(900)
    expect(page.locator("#status")).to_have_text("Classic")
    expect(square("e2")).to_have_attribute("aria-label", "e2, white pawn")
    # Black begins at the top, and Glint makes the first move.
    press("#chess .new")
    page.locator("#new-game [name=level]").select_option("2")
    page.locator("#new-game [name=side]").select_option("-1")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-chess-new.png")
    press("#new-game [value=start]")
    expect(page.locator("#chess small")).to_have_text(re.compile("^Medium"))
    expect(line).to_have_text(re.compile("^Glint: "), timeout=15000)
    assert square("a1").bounding_box()["y"] < square("a8").bounding_box()["y"]
    # A pawn that gets across can become a knight.
    seed("a2a4 b7b5 a4b5 h7h6 b5b6 h6h5 b6a7 h5h4", 1)
    tap("a7")
    tap("b8")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-chess-crown.png")
    press("#crown [value='2']")
    expect(square("b8")).to_have_attribute("aria-label", "b8, white knight")
    # Glint notices when it loses something big.
    seed("e2e4 d7d5 g1f3 d8d6 b1c3 d6a3", 1)
    tap("b2")
    tap("a3")
    expect(line).to_have_text(re.compile("queen"))
    # Check hits the king, and the word shows for a moment.
    seed("e2e4 e7e5 d1h5 b8c6", 1)
    tap("h5")
    tap("f7")
    expect(page.locator("#chess .shout")).to_be_visible()
    expect(page.locator("#chess .shout b")).to_have_text("Check!")
    expect(page.locator("#chess .shout")).to_be_hidden()
    # The shortest way to win.
    page.evaluate("delete localStorage['glint-chess-record']")
    seed("f2f3 e7e5 g2g4", -1)
    expect(line).to_have_text("Your turn")
    tap("d8")
    tap("h4")
    expect(line).to_have_text("Checkmate. You won!")
    page.wait_for_function("star().burst")
    page.wait_for_timeout(900)
    page.screenshot(path=f"screens/{name}-chess-won.png")
    expect(page.locator("#chess .fallen")).to_have_count(1)
    expect(page.locator("#chess .shout")).to_be_hidden()
    page.wait_for_timeout(300)
    page.screenshot(path=f"screens/{name}-chess-over.png")
    # Afterwards, Glint looks back at the mistake, with an arrow for what was better.
    more, line_of_play = page.locator("#chess small"), page.locator("#chess .past input")
    expect(line_of_play).to_be_hidden()
    press("#chess .seat")
    expect(line).to_have_text("Glint: pawn to g4", timeout=15000)
    expect(more).to_have_text(re.compile("^Glint’s mistake · Better: "))
    expect(square("d8")).to_have_attribute("aria-label", "d8, black queen")
    expect(page.locator("#chess .arrow path")).to_have_count(1)
    expect(page.locator("#chess .past i")).to_have_count(1)
    page.wait_for_timeout(1000)
    page.screenshot(path=f"screens/{name}-chess-turn.png")
    assert page.evaluate("""() => { const stage = document.getElementById('stage').getBoundingClientRect(), dots = document.getElementById('pages').getBoundingClientRect();
        return [...document.querySelectorAll('#chess > *, #chess .past')].every(each => { const box = each.getBoundingClientRect();
            return box.top >= stage.top - 1 && box.bottom <= stage.bottom + 1 && box.left >= 0 && box.right <= innerWidth; }); }""")
    # A swipe over the board is one move, and leaves the page where it is.
    box = page.locator(squares).bounding_box()
    middle, wide = box["y"] + box["height"] / 2, box["width"] / 5
    def leaf(way):
        path = [(box["x"] + box["width"] / 2 + way * wide * i / 6, middle) for i in range(7)]
        if touch:
            client = page.context.new_cdp_session(page)
            for i, (x, y) in enumerate(path):
                client.send("Input.dispatchTouchEvent", dict(type="touchMove" if i else "touchStart", touchPoints=[dict(x=x, y=y)]))
            client.send("Input.dispatchTouchEvent", dict(type="touchEnd", touchPoints=[]))
            client.detach()
        else:
            page.mouse.move(*path[0])
            page.mouse.down()
            for at in path[1:]:
                page.mouse.move(*at)
            page.mouse.up()
    leaf(1)
    expect(line).to_have_text("You: pawn to e5")
    expect(more).to_have_text(re.compile("^Move 1 · "))
    expect(page.locator("#chess .arrow path")).to_have_count(0)
    leaf(-1)
    expect(line).to_have_text("Glint: pawn to g4")
    expect(page.locator('#pages [aria-label="Chess"]')).to_have_attribute("aria-current", "true")
    # The line goes anywhere in the game.
    line_of_play.focus()
    page.keyboard.press("Home")
    expect(line).to_have_text("The start")
    page.keyboard.press("End")
    expect(line).to_have_text("Checkmate. You won!")
    press("#chess .seat")
    expect(line).to_have_text("Glint: pawn to g4")
    press("#chess .seat")
    expect(line).to_have_text("Checkmate. You won!")
    expect(square("h4")).to_have_attribute("aria-label", "h4, black queen")
    press("#chess .new")
    expect(page.locator("#new-game .record")).to_have_text("You have won 1 and lost 0")
    press("#new-game [value=cancel]")
    # Taking the last move back takes back the victory too.
    press("#chess .undo")
    expect(square("d8")).to_have_attribute("aria-label", "d8, black queen")
    assert page.evaluate("JSON.parse(localStorage['glint-chess-record'])[0]") == [0, 0, 0]
    # One level follows you: a victory makes Glint play better, and taking it back undoes that.
    press("#chess .new")
    page.locator("#new-game [name=level]").select_option("5")
    expect(page.locator("#new-game .record")).to_contain_text("Now near Beginner")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-chess-match.png")
    press("#new-game [value=start]")
    expect(more).to_have_text(re.compile("^Match me, near Beginner"))
    page.evaluate("""() => { localStorage['glint-chess'] = JSON.stringify({ level: 5, skill: .5, side: -1, played: 'f2f3 e7e5 g2g4'.split(' ') });
        dispatchEvent(new StorageEvent('storage', { key: 'glint-chess' })); }""")
    tap("d8")
    tap("h4")
    expect(line).to_have_text("Checkmate. You won!")
    expect(more).to_contain_text("try harder")
    skill = "JSON.parse(localStorage['glint-chess']).skill"
    assert page.evaluate(skill) == .75
    press("#chess .undo")
    assert page.evaluate(skill) == .5
    # In this game you missed a queen. You give it up, and Glint makes a puzzle of it.
    seed("e2e4 e7e5 g1f3 d8g5 b1c3 g5d8 a2a3 a7a6 b2b3 b7b6 h2h3 h7h6 c1b2 c8b7 f1e2 f8e7 e1g1 g8f6 d2d3 d7d6 d1d2 b8d7", 1)
    dialog, train, puzzles = page.locator("#puzzles"), page.locator("#chess .train"), "JSON.parse(localStorage['glint-chess-puzzles'] ?? '[]')"
    expect(train).to_be_hidden()
    press("#chess .new")
    expect(page.locator("#new-game .train")).to_have_text("Puzzles")
    page.locator("#new-game [name=side]").select_option("1")
    press("#new-game [value=start]")
    expect(train).to_be_visible()
    expect(page.locator("#chess .undo")).to_be_hidden()
    press("#chess .train")
    expect(dialog.locator("[value=own]")).to_have_text("From your games · 1", timeout=30000)
    press("#puzzles [value=cancel]")
    assert page.evaluate(puzzles + ".map(({ line }) => line.slice(0, 2).join())") == ["d8g5,f3g5"]
    # A wrong move goes back.
    press("#chess .train")
    press("#puzzles [value=own]")
    expect(line).to_have_text("Find the best move")
    expect(more).to_have_text(re.compile("^You missed this on "))
    expect(square("g5")).to_have_attribute("aria-label", "g5, black queen")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-chess-puzzle.png")
    tap("b1")
    tap("c3")
    expect(line).to_have_text("You played that back then")
    expect(line).to_have_text("Try another move")
    expect(square("b1")).to_have_attribute("aria-label", "b1, white knight")
    # The first hint is the piece, and the second is its square.
    press("#chess .seat")
    expect(line).to_have_text("Look at your knight")
    expect(page.locator(f"{squares} .advised")).to_have_count(0)
    press("#chess .seat")
    expect(line).to_have_text("Try knight to g5")
    expect(page.locator(f"{squares} .advised.target")).to_have_count(1)
    def solve():
        """Finds every move of the puzzle."""
        for move in page.evaluate(puzzles + "[0].line.filter((_, i) => i % 2)"):
            expect(page.locator(f"{squares} .mine[aria-label^={move[:2]}]")).to_have_count(1)
            if not page.locator(f"{squares} .chosen[aria-label^={move[:2]}]").count():
                tap(move[:2])
            tap(move[2:4])
    solve()
    expect(more).to_have_text("I’ll ask you again later. Tap me for one from Lichess")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-chess-solved.png")
    assert page.evaluate(puzzles + "[0].solved") is None
    press("#chess .new")
    expect(line).to_have_text("Your turn")
    # The next time you find it by yourself, and then it is done.
    press("#chess .new")
    expect(page.locator("#new-game .train")).to_have_text("Puzzles · 1")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-chess-puzzles.png")
    press("#new-game [value=puzzles]")
    expect(dialog.locator(".about")).to_have_text("Chances you missed in your own games.")
    press("#puzzles [value=own]")
    expect(line).to_have_text("Find the best move")
    solve()
    expect(more).to_have_text("Tap me for one from Lichess")
    assert page.evaluate(puzzles + "[0].solved > 0")
    # Lichess has more of them, unless it doesn't answer.
    cors, down = {"Access-Control-Allow-Origin": "*"}, [True]
    def lichess(route):
        url = route.request.url
        if "/api/puzzle/next" in url:
            assert url.endswith("?difficulty=easiest"), url
            if down.pop() if down else False:
                return route.abort()
            return route.fulfill(headers=cors, json=dict(game=dict(pgn="e4 e5 Bc4 Nc6 Qh5 Nf6"), puzzle=dict(id="x", rating=812, solution=["h5f7"])))
        if "/nobody" in url:
            return route.fulfill(status=404, headers=cors)
        assert "/api/games/user/someone?max=10" in url, url
        route.fulfill(headers=cors, body=json.dumps(dict(variant="standard", createdAt=1798000000000, players=dict(white=dict(user=dict(name="x")), black=dict(user=dict(name="Someone"))),
                                                         moves="e4 e5 Qh5 Nc6 Qg4 a6 Qg5 a5 a3 a4")) + "\n")
    page.route("https://lichess.org/**", lichess)
    press("#chess .seat")
    expect(line).to_have_text("No puzzle came")
    expect(more).to_have_text("Couldn’t reach Lichess. Tap me to try again")
    press("#chess .seat")
    expect(line).to_have_text("Find the best move")
    expect(more).to_have_text("From Lichess, rated 812")
    expect(page.locator(f"{squares} .mine[aria-label^=h5]")).to_have_count(1)
    tap("h5")
    tap("f7")
    expect(more).to_have_text("Tap me for the next one")
    press("#chess .new")
    expect(line).to_have_text("Your turn")
    # With your name there, your games from Lichess become puzzles too.
    press("#chess .train")
    name_there, found = dialog.locator("[name=lichess]"), dialog.locator(".found")
    name_there.fill("nobody")
    name_there.press("Enter")
    expect(found).to_have_text("Lichess knows no one called nobody.")
    name_there.fill("someone")
    name_there.press("Enter")
    expect(found).to_have_text("Lichess: 1 new puzzle in 1 game.", timeout=30000)
    assert page.evaluate(puzzles + ".at(-1).line.slice(0, 2).join()") == "g4g5,d8g5"
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-chess-lichess.png")
    press("#puzzles [value=own]")
    expect(more).to_have_text(re.compile("^You missed this on Lichess, "))
    assert square("a1").bounding_box()["y"] < square("a8").bounding_box()["y"]
    press("#chess .new")
    expect(line).to_have_text("Your turn")
    expect(page.locator("#chess .undo")).to_be_disabled()
    assert page.evaluate("JSON.parse(localStorage['glint-chess']).played.length") == 0


# Stands in for Lichess's live side. Its answers are streams, which page.route can't give.
lichess_live = """() => {
    const real = window.fetch, streams = {}, calls = [];
    window.lichess = { calls, down: false,
        send: (name, value) => streams[name].enqueue(new TextEncoder().encode(value ? JSON.stringify(value) + '\\n' : '\\n')),
        close: name => { streams[name].close(); delete streams[name]; }, open: () => Object.keys(streams).sort().join() };
    window.fetch = async (url, options = {}) => {
        const path = String(url).startsWith('https://lichess.org/api/') && String(url).slice(24);
        if (!path || !/^(stream|board|challenge)/.test(path)) return real(url, options);
        if (options.headers?.Authorization !== 'Bearer lio_test') return new Response('{}', { status: 401 });
        if (lichess.down) throw new TypeError('Failed to fetch');
        const name = path === 'stream/event' ? 'events' : path.startsWith('board/game/stream/') ? 'game' : path === 'board/seek' || /^challenge\\/[^/]+$/.test(path) ? 'seek' : '';
        if (!name) { calls.push(path); return new Response('{"ok":true}'); }
        if (options.method === 'POST') calls.push(`${path}?${options.body}`);
        return new Response(new ReadableStream({ start(control) {
            streams[name] = control;
            options.signal?.addEventListener('abort', () => { if (streams[name] === control) delete streams[name]; try { control.error(new DOMException('Stopped', 'AbortError')); } catch { } });
        } }));
    };
}"""


def person(page, name, press, touch):
    """A game against a person on Lichess, from logging in to looking back."""
    line, more, squares = page.locator("#chess p"), page.locator("#chess small"), "#chess .squares"
    square = lambda at: page.locator(f"{squares} [aria-label^={at}]")
    tap = lambda at: press(f"{squares} [aria-label^={at}]")
    button = page.locator("#chess .new")
    send = lambda stream, value: page.evaluate("([stream, value]) => lichess.send(stream, value)", [stream, value])
    opened = lambda *names: page.wait_for_function("names => lichess.open() === names", arg=",".join(sorted(names)))
    calls = lambda: page.evaluate("lichess.calls.splice(0)")
    cors = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "*"}
    asked = {}
    def login(route):
        query = {key: value[0] for key, value in parse_qs(urlparse(route.request.url).query).items()}
        asked.update(query)
        route.fulfill(status=302, headers={"Location": f"{query['redirect_uri']}?code=liu_test&state={query['state']}"})
    def token(route):
        asked[route.request.method] = route.request.post_data or ""
        route.fulfill(headers=cors, json=dict(token_type="Bearer", access_token="lio_test", expires_in=1))
    page.route("https://lichess.org/oauth?**", login)
    page.route("https://lichess.org/api/token", token)
    page.route("https://lichess.org/api/account", lambda route: route.fulfill(headers=cors, json=dict(username="Someone")))
    page.add_init_script(f"({lichess_live})()")
    game = "(JSON.parse(localStorage['glint-chess'] ?? 'null')?.played ?? []).join()"
    before = page.evaluate(game)
    press('#pages [aria-label="Chess"]')
    page.wait_for_timeout(900)
    press("#chess .new")
    press("#new-game [value=person]")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-lichess-login.png")
    press("#person [value=login]")
    expect(page.locator("#person .who")).to_have_text("Someone", timeout=60000)
    assert asked["scope"] == "board:play" and "code_verifier=" in asked["POST"] and "state=" not in page.url, (asked, page.url)
    page.wait_for_timeout(900)
    page.screenshot(path=f"screens/{name}-lichess-person.png")
    # It hears of the game you have already, and doesn't take it for the new one.
    start = lambda id, name: dict(type="gameStart", game=dict(gameId=id, opponent=dict(username=name), speed="rapid", compat=dict(board=True), variant=dict(key="standard")))
    opened("events")
    send("events", start("older", "Olga"))
    expect(page.locator("#person [value=resume]")).to_have_text("Go on against Olga")
    press("#person [value=anyone]")
    expect(line).to_have_text("Looking for someone…")
    expect(more).to_have_text("10 min")
    opened("events", "seek")
    assert calls() == ["board/seek?time=10&increment=0&rated=false"]
    page.wait_for_timeout(500)
    page.screenshot(path=f"screens/{name}-lichess-seek.png")
    expect(button).to_have_text("Cancel")
    state = lambda moves, white=600000, black=600000, **rest: dict(type="gameState", moves=moves, wtime=white, btime=black, winc=0, binc=0, status="started") | rest
    full = lambda *what, **rest: dict(type="gameFull", id="new", variant=dict(key="standard"), clock=dict(initial=600000, increment=0), rated=False, initialFen="startpos",
                                     white=dict(id="anna", name="Anna", rating=1012), black=dict(id="someone", name="Someone", rating=990), state=state(*what, **rest))
    send("events", start("new", "Anna"))
    opened("events", "game")
    send("game", full(""))
    expect(line).to_have_text("Anna is thinking")
    expect(more).to_have_text("1012 · 10 min")
    expect(page.locator(f"{squares} .mine")).to_have_count(0)
    send("game", state("e2e4"))
    expect(line).to_have_text("Anna: pawn to e4")
    # You move, and Lichess hears of it.
    tap("e7")
    tap("e5")
    expect(square("e5")).to_have_attribute("aria-label", "e5, black pawn")
    page.wait_for_function("lichess.calls.length")
    assert calls() == ["board/game/new/move/e7e5"]
    send("game", state("e2e4 e7e5"))
    send("game", state("e2e4 e7e5 d1h5", 590000, 580000))
    expect(line).to_have_text("Anna: queen to h5")
    expect(page.locator("#chess .me")).to_have_class(re.compile("runs"))
    page.wait_for_function("document.querySelector('#chess .me time').textContent < '9:39'")
    expect(page.locator("#chess .them time")).to_have_text("9:50")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-lichess-game.png")
    assert page.evaluate("""() => { const stage = document.getElementById('stage').getBoundingClientRect();
        return [...document.querySelectorAll('#chess > *, #chess .clocks, #chess .new')].every(each => { const box = each.getBoundingClientRect();
            return box.top >= stage.top - 1 && box.bottom <= stage.bottom + 1 && box.left >= 0 && box.right <= innerWidth; }); }""")
    # Glint gives no hints here.
    press("#chess .seat")
    expect(line).to_have_text("No hints here")
    expect(page.locator(f"{squares} .chosen")).to_have_count(0)
    # A draw, which you turn down.
    send("game", state("e2e4 e7e5 d1h5", 590000, 570000, wdraw=True))
    expect(line).to_have_text("Anna offers a draw")
    expect(button).to_have_text("Answer")
    press("#chess .new")
    expect(page.locator("#match-options [value=draw]")).to_have_text("Accept the draw")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-lichess-draw.png")
    press("#match-options [value=nodraw]")
    page.wait_for_function("lichess.calls.length")
    assert calls() == ["board/game/new/draw/no"]
    send("game", state("e2e4 e7e5 d1h5", 590000, 565000))
    # The connection breaks in the middle of your move. The move arrives when it is back.
    page.evaluate("lichess.down = true")
    page.evaluate("lichess.close('game')")
    expect(line).to_have_text("Lost the connection")
    tap("b8")
    tap("c6")
    page.wait_for_timeout(500)
    assert calls() == []
    page.evaluate("lichess.down = false")
    opened("events", "game")
    page.wait_for_function("lichess.calls.length")
    assert calls() == ["board/game/new/move/b8c6"]
    send("game", full("e2e4 e7e5 d1h5 b8c6", 585000, 560000))
    expect(line).to_have_text("Anna is thinking")
    # After a reload you are back in the game, on whatever page Glint opens.
    page.reload()
    page.wait_for_selector("#status:text-is('Classic')", state="attached")
    if page.locator('#pages [aria-label="Chess"]').get_attribute("aria-current") != "true":
        page.evaluate("""() => document.querySelector('#pages [aria-label="Chess"]').click()""")
    page.wait_for_function("lichess.open().includes('game')")
    send("game", full("e2e4 e7e5 d1h5 b8c6 f1c4", 580000, 555000))
    expect(line).to_have_text("Anna: bishop to c4")
    send("game", dict(type="opponentGone", gone=True, claimWinInSeconds=1))
    expect(line).to_have_text("Anna has left")
    expect(button).to_have_text("Claim")
    send("game", dict(type="opponentGone", gone=False))
    expect(button).to_have_text("Options")
    tap("g8")
    tap("f6")
    page.wait_for_function("lichess.calls.length")
    send("game", state("e2e4 e7e5 d1h5 b8c6 f1c4 g8f6"))
    send("game", state("e2e4 e7e5 d1h5 b8c6 f1c4 g8f6 h5f7", status="mate", winner="white"))
    page.evaluate("lichess.close('game')")
    expect(line).to_have_text("Checkmate. Anna won")
    expect(page.locator("#chess .fallen")).to_have_count(1)
    page.wait_for_timeout(3600)
    page.screenshot(path=f"screens/{name}-lichess-over.png")
    # Now Glint may help you look back.
    press("#chess .seat")
    expect(more).to_have_text(re.compile("^Your mistake"), timeout=20000)
    press("#chess .new")
    expect(button).to_have_text("New game")
    assert page.evaluate(game) == before
    # Someone asks you.
    calls()
    challenge = dict(id="asked", challenger=dict(name="Bo", rating=800), variant=dict(key="standard"), rated=False, speed="rapid", timeControl=dict(type="clock", limit=600, increment=5))
    page.wait_for_function("lichess.open() === 'events'")
    send("events", dict(type="challenge", challenge=challenge, compat=dict(board=True)))
    expect(page.locator("#invite h2")).to_have_text("Bo wants to play")
    expect(page.locator("#invite p")).to_have_text("Rated 800. 10 min + 5 s a move, just for fun.")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-lichess-invite.png")
    press("#invite [value=decline]")
    page.wait_for_function("lichess.calls.length")
    assert calls() == ["challenge/asked/decline"]
    # A friend says no.
    press("#chess .new")
    press("#new-game [value=person]")
    page.locator("#person [name=rival]").fill("Bo")
    press("#person [value=friend]")
    expect(line).to_have_text("Waiting for Bo…")
    page.wait_for_function("lichess.open().includes('seek')")
    send("seek", dict(done="declined"))
    page.evaluate("lichess.close('seek')")
    expect(line).to_have_text("They said no")
    press("#chess .new")
    expect(button).to_have_text("New game")
    press("#chess .new")
    press("#new-game [value=person]")
    press("#person [data-logout]")
    expect(page.locator("#person [value=login]")).to_be_visible()
    page.wait_for_timeout(300)
    assert "DELETE" in asked, "Lichess was not told of the logout"
    press("#person [value=cancel]")
    page.wait_for_function("lichess.open() === ''")


def capshots(page, name, press, touch):
    """A round against a Glint that is hard to beat: shoot, leave, come back and lose."""
    line, platform = page.locator("#capshots p"), page.locator("#capshots .arena")
    page.evaluate("localStorage.removeItem('glint-capshots')")
    expect(line).to_have_text("Capshots")
    page.wait_for_timeout(600)
    assert page.evaluate("""() => { const stage = document.getElementById('stage').getBoundingClientRect();
        return [...document.querySelectorAll('#capshots > :not([hidden])')].every(each => { const box = each.getBoundingClientRect();
            return box.top >= stage.top - 1 && box.bottom <= stage.bottom + 1 && box.left >= 0 && box.right <= innerWidth; }); }""")
    page.screenshot(path=f"screens/{name}-capshots.png")
    press("#capshots .arena")
    expect(platform).to_have_attribute("aria-label", "Shoot and turn around. You 0, Glint 0")
    page.wait_for_timeout(400)
    press("#capshots .arena")
    page.wait_for_timeout(120)
    page.screenshot(path=f"screens/{name}-capshots-shot.png")
    # Dragging on the platform during a round doesn't turn the page, but leaving pauses it.
    swipe(page, -1, touch, start=.5)
    expect(page.locator("#pages [aria-current=true]")).to_have_attribute("aria-label", "Capshots")
    page.keyboard.press("ArrowLeft")
    expect(line).to_have_text("Paused")
    page.keyboard.press("ArrowRight")
    page.wait_for_timeout(1200)
    expect(line).to_have_text("Paused")
    page.keyboard.press("Space")
    expect(platform).to_have_attribute("aria-label", re.compile("^Shoot and turn around"))
    # Without a finger to help you, Glint takes your caps.
    expect(line).to_have_text("Winner shot!", timeout=90000)
    page.wait_for_timeout(250)
    page.screenshot(path=f"screens/{name}-capshots-winner.png")
    expect(line).to_have_text("Glint won")
    assert page.evaluate("JSON.parse(localStorage['glint-capshots'])") == dict(streak=0, best=0)


def battle(page, name, press, touch):
    """The other game on the page: move, shoot, dash and pause in the Arena, and play until somebody has five caps."""
    line, field = page.locator("#capshots p"), page.locator("#capshots .field[data-game=arena]")
    page.evaluate("localStorage.removeItem('glint-arena')")
    press("#capshots [data-mode=arena]")
    expect(line).to_have_text("Arena")
    expect(page.locator("#capshots .arena")).to_be_hidden()
    page.wait_for_timeout(400)
    inside = """() => { const box = document.querySelector('#capshots .side').getBoundingClientRect(), stage = document.getElementById('stage').getBoundingClientRect();
        return box.top >= stage.top && box.bottom <= stage.bottom && box.left >= 0 && box.right <= innerWidth; }"""
    assert page.evaluate(inside)
    for selection in ("map=downtown", "map=site", "level=Easy", "level=Hard"):
        selector = f"#capshots [data-game=arena] [data-{selection}]"
        press(selector)
        expect(page.locator(selector)).to_have_attribute("aria-pressed", "true")
    assert page.evaluate("JSON.parse(localStorage['glint-arena-options'])") == dict(map="site", level="Hard")
    page.screenshot(path=f"screens/{name}-arena.png")
    press("#capshots .play")
    expect(page.locator("body")).to_have_class(re.compile("battling"))
    expect(page.locator("header")).to_be_hidden()
    page.wait_for_timeout(300)
    # Three, two, one.
    page.wait_for_timeout(1900)
    # The whole window is the game's, and nothing has to scroll.
    box = field.bounding_box()
    assert box["height"] >= page.viewport_size["height"] - 1, box
    assert page.evaluate("document.documentElement.scrollHeight <= innerHeight + 1")
    if touch:
        client = page.context.new_cdp_session(page)
        send = lambda kind, *at: client.send("Input.dispatchTouchEvent", dict(type=kind, touchPoints=[dict(x=x, y=y, id=i) for i, (x, y) in enumerate(at)]))
        left, right = (box["width"] * .2, box["height"] - 80), (box["width"] * .8, box["height"] - 80)
        send("touchStart", left)
        send("touchStart", left, right)
        for i in range(1, 6):
            send("touchMove", (left[0] + 8 * i, left[1] - 4 * i), (right[0] - 8 * i, right[1] - 6 * i))
        page.wait_for_timeout(700)
        page.screenshot(path=f"screens/{name}-arena-play.png")
        send("touchEnd")
        client.detach()
        press("#capshots [data-game=arena] .dash")
        page.wait_for_timeout(200)
        press("#capshots [data-game=arena] .hold")
    else:
        page.mouse.move(box["width"] / 2, box["height"] / 2)
        page.mouse.down()
        # These do other things when no match is on.
        for key in ("s", "d", "ArrowRight"):
            page.keyboard.down(key)
        page.keyboard.press("Space")
        page.wait_for_timeout(700)
        page.screenshot(path=f"screens/{name}-arena-play.png")
        for key in ("s", "d", "ArrowRight"):
            page.keyboard.up(key)
        page.mouse.up()
        page.keyboard.press("Escape")
    expect(line).to_have_text("Paused")
    expect(page.locator("#capshots .arena-options[data-game=arena]")).to_be_hidden()
    expect(page.locator("#pages [aria-current=true]")).to_have_attribute("aria-label", "Capshots")
    expect(page.locator("header")).to_be_visible()
    press("#capshots .play")
    expect(page.locator("body")).to_have_class(re.compile("battling"))
    # During the close-up, D must not switch to Glint's demo.
    page.locator("#capshots [data-game=arena] .hold").wait_for(state="hidden", timeout=240000)
    page.keyboard.press("d")
    expect(page.locator("#pages [aria-current=true]")).to_have_attribute("aria-label", "Capshots")
    # Without you, the others fight it out.
    expect(page.locator("#capshots .tally")).to_be_visible(timeout=240000)
    expect(line).to_have_text(re.compile("^(Glint|Zip|Chip) won$"))
    page.wait_for_timeout(300)
    assert page.evaluate(inside)
    page.screenshot(path=f"screens/{name}-arena-over.png")
    assert page.evaluate("JSON.parse(localStorage['glint-arena'])")["played"] == 1
    # The Duel is where you left it.
    press("#capshots [data-mode=duel]")
    expect(line).to_have_text("Glint won")
    expect(field).to_be_hidden()


def outbreak(page, name, press, touch):
    """The third game on the page: hold out against the infected, pause, and be overrun when you do nothing."""
    line, field = page.locator("#capshots p"), page.locator("#capshots .field[data-game=outbreak]")
    page.evaluate("localStorage.removeItem('glint-outbreak')")
    press("#capshots [data-mode=outbreak]")
    expect(line).to_have_text("Outbreak")
    expect(page.locator("#capshots .arena")).to_be_hidden()
    expect(page.locator("#capshots .field[data-game=arena]")).to_be_hidden()
    press("#capshots [data-game=outbreak] [data-level=Hard]")
    assert page.evaluate("JSON.parse(localStorage['glint-outbreak-options'])")["level"] == "Hard"
    page.wait_for_timeout(300)
    page.screenshot(path=f"screens/{name}-outbreak.png")
    press("#capshots .play")
    expect(page.locator("body")).to_have_class(re.compile("battling"))
    page.wait_for_timeout(5500)
    page.screenshot(path=f"screens/{name}-outbreak-play.png")
    press("#capshots [data-game=outbreak] .hold")
    expect(line).to_have_text("Paused")
    press("#capshots .play")
    # You alone, and you don't fight back.
    expect(page.locator("#capshots .tally")).to_be_visible(timeout=120000)
    expect(line).to_have_text("Overrun")
    page.wait_for_timeout(300)
    page.screenshot(path=f"screens/{name}-outbreak-over.png")
    saved = page.evaluate("JSON.parse(localStorage['glint-outbreak'])")
    assert saved["played"] == 1 and saved["wins"] == 0 and saved["best"]["Hard"] >= 1, saved
    press("#capshots [data-mode=duel]")
    expect(field).to_be_hidden()


def widgets(page, name, press, gemini):
    touch = name != "desktop"
    dots = page.locator("#pages button")

    def at(index):
        expect(dots.nth(index)).to_have_attribute("aria-current", "true")
        page.wait_for_function("i => +getComputedStyle(document.querySelectorAll('#pages button')[i]).getPropertyValue('--near') === 1", arg=index)

    assert page.locator("#motion").get_attribute("aria-pressed") == "true"
    mood = page.locator("#status").text_content()
    swipe(page, -1, touch)
    at(1)
    follow(page)
    expect(page.locator("#status")).to_have_text(mood)  # A swipe is not a tap.
    expect(page.locator("#time")).to_have_attribute("aria-label", re.compile(r"^\d\d:\d\d, "))
    assert page.locator("#time path").count() == 4
    page.screenshot(path=f"screens/{name}-clock.png")

    # Below the clock: a month with today marked. Every month's days stand under the right weekday.
    swipe(page, -1, touch, vertical=True)
    level(page, 2, "clock")
    at(1)
    page.wait_for_timeout(900)
    assert page.evaluate("+document.querySelector('.month [aria-current]').textContent === new Date().getDate()")
    page.screenshot(path=f"screens/{name}-calendar.png")
    title = page.locator("#calendar h3").text_content()
    for _ in range(14):
        press('[aria-label="Next month"]')
        assert page.evaluate("""() => {
            const days = [...document.querySelectorAll('.month span')].filter(day => day.style.scale !== '0');
            const column = day => +days[day - 1].style.getPropertyValue('--column');
            const start = new Date(Date.parse('1 ' + document.querySelector('#calendar h3').textContent));
            const count = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
            return days.length === count && column(1) === start.getDay() && column(count) === (start.getDay() + count - 1) % 7;
        }"""), page.locator("#calendar h3").text_content()
    expect(page.locator(".month [aria-current]")).to_have_count(0)
    press('[aria-label="Previous month"]')
    page.keyboard.press("ArrowUp")
    level(page, 1, "clock")
    swipe(page, -1, touch, vertical=True)
    level(page, 2, "clock")
    expect(page.locator("#calendar h3")).to_have_text(title)

    # Below the month: events, once the calendars are connected.
    swipe(page, -1, touch, vertical=True)
    level(page, 3, "clock")
    press(".agenda>button")
    page.screenshot(path=f"screens/{name}-calendars-setup.png")
    page.locator("#events [name=passcode]").fill("sparkle")
    press("#events .primary")
    expect(page.locator("#hint")).to_contain_text("no calendar links")
    gemini.linked = True
    press(".agenda>button")
    press("#events .primary")
    rows = page.locator(".agenda .event")
    expect(rows).to_have_count(8)
    expect(rows.nth(0)).to_contain_text("TodayJulaften")
    expect(rows.nth(1)).to_have_text(re.compile("10:00Tannlege$"))
    expect(rows.nth(2)).to_contain_text("Planning")
    expect(rows.nth(3)).to_have_text(re.compile("18:00Trening$"))
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-events.png")
    planning(page, name, press, gemini)
    swipe(page, -1, touch, vertical=True)
    level(page, 4, "clock")
    for _ in range(2):
        page.keyboard.press("ArrowUp")
    level(page, 2, "clock")
    assert page.evaluate("document.querySelector('.month [aria-current]').dataset.busy") == "google"
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-busy.png")
    today = page.locator(".month [aria-current]")
    today.tap() if touch else today.click()
    level(page, 3, "clock")
    page.wait_for_timeout(100)

    views(page, name, press, touch, at)

    # Reminders, with notes below. Without a page to ask, both can be typed.
    swipe(page, -1, touch)
    at(3)
    expect(page.locator("#notes .panel")).to_have_count(2)
    page.screenshot(path=f"screens/{name}-reminders-empty.png")
    open_panel, form = page.locator("#notes .panel:not([inert])"), page.locator("#reminder")
    tomorrow = (date.today() + timedelta(1)).isoformat()
    for text, at_time, repeat in (("Ringe mamma", "16:00", ""), ("Ta med gaver og saueskinn til mormor og morfar på Nesodden i kveld", "930", ""),
                                  ("Vanne plantene", "8", "daily"), ("Levere pakke", "12.15", "")):
        press("#notes .panel:not([inert]) .head button")
        form.locator("[name=text]").fill(text)
        form.locator("[name=date]").fill(tomorrow)
        form.locator("[name=repeat]").select_option(repeat)
        if text == "Ringe mamma":
            form.locator("[name=time]").fill("fire")
            press("#reminder [value=save]")
            expect(form).to_be_visible()
            # A time that has passed is fine again on another day.
            form.locator("[name=date]").fill((date.today() - timedelta(1)).isoformat())
            form.locator("[name=time]").fill("16:00")
            form.evaluate("form => form.querySelector('[name=date]').removeAttribute('min')")
            press("#reminder [value=save]")
            assert form.locator("[name=time]").evaluate("e => e.validationMessage") == "That time has passed."
            form.locator("[name=date]").fill(tomorrow)
            assert form.locator("[name=time]").evaluate("e => e.validity.valid")
        form.locator("[name=time]").fill(at_time)
        if text == "Ringe mamma":
            page.wait_for_timeout(700)
            page.screenshot(path=f"screens/{name}-reminder-form.png")
        press("#reminder [value=save]")
        expect(form).to_be_hidden()
    expect(page.locator("#hint")).to_contain_text("Glint reminds you:")
    expect(page.locator("#notes .panel")).to_have_count(3)
    expect(open_panel.locator(".text")).to_have_text(["Vanne plantene", re.compile("^Ta med gaver"), "Levere pakke"])
    expect(open_panel.locator("small")).to_have_text(["Daily 08:00", re.compile(r"^\w+ 09:30$"), re.compile(r"^\w+ 12:15$")])
    page.wait_for_timeout(400)
    page.screenshot(path=f"screens/{name}-reminders.png")
    inside = """() => { const stage = document.getElementById('stage').getBoundingClientRect();
        return [...document.querySelectorAll('#notes .panel:not([inert]) > *')].every(each => { const box = each.getBoundingClientRect();
            return box.top >= stage.top && box.bottom <= stage.bottom && box.left >= 0 && box.right <= innerWidth; }); }"""
    assert page.evaluate(inside)
    press("#notes .text >> text=Levere pakke")
    expect(form.locator("[name=time]")).to_have_value("12:15")
    press("#reminder [value=remove]")
    expect(page.locator("#notes .tick")).to_have_count(3)
    press("#notes .note:has-text('Ringe mamma') .tick")
    page.wait_for_function("star().burst")
    expect(page.locator("#notes .tick")).to_have_count(2, timeout=5000)
    swipe(page, -1, touch, vertical=True)
    level(page, 1, "notes")
    for text in ("Nøkkelen ligger under matta", "Gaveideer til mamma: en bok om hagen, ullsokker i en fin farge, en god kaffe og billetter til konserten i februar"):
        press("#notes .panel:not([inert]) .head button")
        page.locator("#note textarea").fill(text)
        if "bok" in text:
            page.wait_for_timeout(700)
            page.screenshot(path=f"screens/{name}-note-form.png")
            # Without room for it, the form stays open with the text, and the same tap works later.
            page.evaluate("() => { window.room = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); }; }")
            press("#note [value=save]")
            assert "couldn’t save" in page.locator("#note textarea").evaluate("e => e.validationMessage")
            expect(page.locator("#note")).to_be_visible()
            page.evaluate("() => { Storage.prototype.setItem = window.room; }")
        press("#note [value=save]")
    slips = page.locator("#notes .slip")
    expect(slips).to_have_text([re.compile("^Gaveideer"), re.compile("^Nøkkelen")])
    page.wait_for_timeout(400)
    page.screenshot(path=f"screens/{name}-notes.png")
    assert page.evaluate(inside)
    press("#notes .slip >> text=Nøkkelen")
    press("#note [value=remove]")
    expect(slips).to_have_count(1)
    page.wait_for_timeout(600)
    page.screenshot(path=f"screens/{name}-note-removed.png")
    press("#undo button")
    expect(slips).to_have_text([re.compile("^Gaveideer"), re.compile("^Nøkkelen")])
    # A draft survives Escape, and Cancel can be taken back.
    press("#notes .panel:not([inert]) .head button")
    page.locator("#note textarea").fill("Halvferdig")
    page.keyboard.press("Escape")
    expect(page.locator("#note")).to_be_hidden()
    expect(page.locator("#hint")).to_contain_text("draft is kept")
    press("#notes .panel:not([inert]) .head button")
    expect(page.locator("#note textarea")).to_have_value("Halvferdig")
    press("#note [value=cancel]")
    press("#undo button")
    expect(page.locator("#note textarea")).to_have_value("Halvferdig")
    press("#note [value=cancel]")
    press("#notes .slip >> text=Nøkkelen")
    press("#note [value=remove]")
    expect(slips).to_have_count(1)

    swipe(page, -1, touch)
    at(4)
    page.locator("[data-player=files]").set_input_files([
        dict(name=title, mimeType="audio/wav", buffer=voice.read_bytes()) for title in ("Song 10.wav", "Song 2.wav")])
    toggle = page.locator("[data-player=toggle]")
    expect(page.locator("[data-player=title]")).to_have_text("Song 2")
    expect(toggle).to_have_attribute("aria-label", "Pause")
    expect(page.locator("[data-player=time]")).to_contain_text("/ 0:04")
    press("[data-player=next]")
    expect(page.locator("[data-player=title]")).to_have_text("Song 10")
    page.wait_for_function("+document.querySelector('[data-player=seek]').value > .1")
    page.screenshot(path=f"screens/{name}-music.png")
    centre = lambda box: box["x"] + box["width"] / 2
    assert abs(centre(toggle.bounding_box()) - centre(page.locator("#stage").bounding_box())) < 2
    press("[data-player=toggle]")
    expect(toggle).to_have_attribute("aria-label", "Play")
    line = page.locator("[data-player=seek]").bounding_box()
    (page.touchscreen.tap if touch else page.mouse.click)(line["x"] + line["width"] * .5, line["y"] + line["height"] / 2)
    page.wait_for_function("Math.abs(document.querySelector('[data-player=seek]').value - .5) < .02")
    swipe(page, 1, touch, vertical=True)
    level(page, 0)
    press("[data-player=shuffle]")
    expect(page.locator("[data-player=shuffle]")).to_have_attribute("aria-pressed", "true")
    swipe(page, -1, touch, vertical=True)
    level(page, 1)
    swipe(page, -1, touch, vertical=True)
    level(page, 2)
    press(".list button >> text=Song 2")
    level(page, 1)
    expect(page.locator("[data-player=title]")).to_have_text("Song 2")
    press("[data-player=toggle]")

    swipe(page, -1, touch)
    at(5)
    asked = []
    def youtube(route):
        asked.append(route.request.url)
        if "/oembed" in route.request.url:
            return route.fulfill(headers={"Access-Control-Allow-Origin": "*"}, json=dict(title="Liquid motion in twelve minutes"))
        route.fulfill(content_type="text/html", body="<body style='margin:0;background:#333'>")
    page.route("https://www.youtube.com/**", youtube)
    page.route("https://www.youtube.com/iframe_api", lambda route: route.fulfill(content_type="text/javascript", body=FAKE_PLAYER))
    page.route("https://i.ytimg.com/**", lambda route: route.fulfill(
        content_type="image/svg+xml", body="<svg xmlns='http://www.w3.org/2000/svg' width='320' height='180'><path fill='#73b0d4' d='M0 0h320v180H0z'/></svg>"))
    page.screenshot(path=f"screens/{name}-youtube-start.png")
    form = page.locator("#video")
    press("#youtube .add")
    form.locator("[name=url]").fill("vg.no")
    press("#video [value=save]")
    expect(form).to_be_visible()
    for link, title in (("https://youtu.be/dQw4w9WgXcQ?si=x", ""), ("https://www.youtube.com/playlist?list=PLabcdefghijklmnop", "Focus"),
                        ("https://www.youtube.com/watch?v=abcdefghijk", "Lo-fi")):
        press("#youtube .add") if form.get_attribute("open") is None else None
        form.locator("[name=url]").fill(link)
        form.locator("[name=name]").fill(title)
        press("#video [value=save]")
    saved = page.locator("#youtube .tiles button:not(.add)")
    expect(saved).to_have_count(3)
    expect(saved.first).to_have_text("Liquid motion in twelve minutes")
    page.wait_for_timeout(300)
    expect(page.locator("#hint")).to_have_text("Hold a video for more")
    page.screenshot(path=f"screens/{name}-youtube.png")
    saved.first.tap() if touch else saved.first.click()
    frame = page.locator(".tube iframe")
    expect(frame).to_have_attribute("src", re.compile(r"^https://www\.youtube\.com/embed/dQw4w9WgXcQ\?autoplay=1"))
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-video.png")
    # YouTube's rules: at least 200 by 200 pixels, and nothing on top.
    box = frame.bounding_box()
    assert box["width"] >= 200 and box["height"] >= 200, box
    assert page.evaluate("""([x, y, w, h]) => [.04, .5, .96].every(i => [.04, .5, .96].every(j =>
        document.elementFromPoint(x + w * i, y + h * j)?.tagName === 'IFRAME'))""", list(box.values()))
    press("#tv .shut")
    expect(frame).to_have_count(0)
    at(5)
    saved.first.click(button="right")
    press("#more-video >> text=Change or remove")
    press("#video [value=remove]")
    expect(saved).to_have_count(2)
    # Search, watch a result and save another one.
    page.evaluate("localStorage.removeItem('glint-youtube-search')")
    find = page.locator("#youtube .find input")
    find.fill("lava & lamps")
    page.keyboard.press("Enter")
    page.screenshot(path=f"screens/{name}-youtube-key.png")
    page.locator("#connect-youtube input").fill("sparkle")
    follow(page)
    page.evaluate("window.shape0 = star().shape")
    press("#connect-youtube .primary")
    expect(saved).to_have_count(12)
    expect(saved.first.locator("span:not(.picture)")).to_have_text(["Lava lamps & liquid shapes, part 1", "Slow Things", "12:34 · 2 h ago"])
    expect(find).to_have_value("lava & lamps")
    expect(page.locator("#hint")).to_have_text("Hold a video for more")
    page.wait_for_timeout(300)
    page.screenshot(path=f"screens/{name}-youtube-search.png")
    # Only the results scroll, and the wobble never brings up the page's scrollbars.
    still = find.bounding_box()
    page.evaluate("""() => { window.moved = 0; window.spill = 0; const root = document.documentElement; (function look() {
        moved = Math.max(moved, Math.abs(document.querySelector('.find').getBoundingClientRect().top - (window.top0 ??= document.querySelector('.find').getBoundingClientRect().top)));
        spill = Math.max(spill, root.scrollWidth - innerWidth, root.scrollHeight - innerHeight); requestAnimationFrame(look); })(); }""")
    swipe(page, -1, touch, vertical=True)
    level(page, 1, "youtube")
    assert find.bounding_box() == still and page.evaluate("moved") == 0
    saved.nth(4).tap() if touch else saved.nth(4).click()
    expect(frame).to_have_attribute("src", re.compile("/embed/video-00004"))
    press("#tv .shut")
    saved.nth(4).click(button="right")
    press("#more-video >> text=/^Save$/")
    expect(page.locator("#hint")).to_have_text("Saved to your videos")
    for text, answer in (("nothing", "Nothing found"), ("too many", None)):
        find.fill(text)
        page.keyboard.press("Enter")
        if answer:
            expect(page.locator("#youtube .videos p")).to_have_text(answer)
    expect(page.locator("#hint")).to_have_text("No searches left today.")
    expect(saved).to_have_count(3)
    expect(saved.nth(2).locator(".name")).to_have_text("Lava lamps & liquid shapes, part 5")
    watching(page, name, press, gemini)
    # Typing in the search bar is not a shortcut key.
    find.fill("")
    find.press_sequentially("m2 fd")
    expect(find).to_have_value("m2 fd")
    expect(page.locator("#motion")).to_have_attribute("aria-pressed", "true")
    at(5)
    page.keyboard.press("Escape")
    # Leaving the page stops the video.
    saved.first.tap() if touch else saved.first.click()
    expect(frame).to_have_count(1)
    page.keyboard.press("ArrowLeft")
    at(4)
    expect(frame).to_have_count(0)

    swipe(page, -1, touch)
    at(5)
    swipe(page, -1, touch)
    at(6)
    keypad(page, name, press, touch, at)

    swipe(page, -1, touch)
    at(7)
    press("#github button")
    page.screenshot(path=f"screens/{name}-github-setup.png")
    press("#connect-github .primary")
    facts = page.locator(".facts span")
    expect(facts).to_have_count(3)
    expect(facts.nth(0)).to_have_text("0 today")
    expect(facts.nth(1)).to_have_text("3 days in a row")
    page.wait_for_timeout(400)
    page.screenshot(path=f"screens/{name}-github.png")
    # The fifth build has a page of its own.
    for index, (title, count) in enumerate([("Builds", 4), ("Builds", 1), ("Pull requests", 2)], 1):
        swipe(page, -1, touch, vertical=True)
        level(page, index, "github")
        expect(page.locator(f'.panel:not([inert])[aria-label="{title}"] .job')).to_have_count(count)
        page.screenshot(path=f"screens/{name}-{title.split()[0].lower()}.png")

    # The developer keys know the same.
    press('#pages [aria-label="Keys"]')
    at(6)
    swipe(page, -1, touch, vertical=True)
    level(page, 1, "keypad")
    keys = page.locator('[aria-label="Developer keys"] .key')
    expect(keys.nth(0)).to_have_attribute("data-state", "running")
    expect(keys.nth(1)).to_have_attribute("aria-label", "Capshots, failed, Tune the HUD spacing on small screens")
    expect(keys.nth(3)).to_have_text("1To review")
    expect(keys.nth(5)).to_have_text("0Contributions")
    fits(page, "Developer keys")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-keys-developer.png")
    press('[aria-label="Developer keys"] .key:nth-child(2)')
    assert page.evaluate("opened.at(-1)") == "https://github.com/steffhe/Capshots/failure"
    keys.nth(2).click(button="right")
    page.locator("#key [name=which]").select_option("Glint")
    press("#key [value=save]")
    expect(keys.nth(2)).to_contain_text("Glint")
    swipe(page, -1, touch)
    at(7)

    # What Glint remembers, with the conversations below. Each note takes two taps to delete.
    day = 86400000
    said = ["Heter Steffen", "Liker sterk kaffe, og helst fra en liten kopp om morgenen før alle de andre i huset har stått opp",
            "Works as a developer and made Glint", "Har en katt som heter Pus"]
    gemini.notes = [dict(number=i, kind="fact", text=text, at=time.time() * 1000 - i * day) for i, text in enumerate(said, 1)] + [
        dict(number=5, kind="talk", text="Planla en hyttetur til Hemsedal i romjula.", at=time.time() * 1000 - day)]
    passcode = page.evaluate("localStorage.getItem('glint-passcode')")
    page.evaluate("localStorage.removeItem('glint-passcode')")
    swipe(page, -1, touch)
    at(8)
    press("#memory .primary")
    page.locator("#open-memory [name=passcode]").fill(passcode)
    page.screenshot(path=f"screens/{name}-memory-setup.png")
    press("#open-memory .primary")
    notes = page.locator("#memory .note")
    expect(notes).to_have_count(5)
    page.wait_for_timeout(400)
    assert page.evaluate("""() => { const stage = document.getElementById('stage').getBoundingClientRect();
        return [...document.querySelectorAll('#memory .panel:not([inert]) > *')].every(each => { const box = each.getBoundingClientRect();
            return box.top >= stage.top && box.bottom <= stage.bottom && box.left >= 0 && box.right <= innerWidth; }); }""")
    cut = "(() => { const text = document.querySelectorAll('#memory .note span')[1]; return text.scrollHeight > text.clientHeight + 2; })()"
    assert page.evaluate(cut)
    press("#memory .note:nth-of-type(2) span")
    assert not page.evaluate(cut)
    press("#memory .note:nth-of-type(2) span")
    press("#memory .note:nth-of-type(2) button")
    page.screenshot(path=f"screens/{name}-memory.png")
    expect(notes).to_have_count(5)
    press("#memory .sure")
    expect(notes).to_have_count(4)
    assert [note["number"] for note in gemini.notes] == [1, 3, 4, 5], gemini.notes
    swipe(page, -1, touch, vertical=True)
    level(page, 1, "memory")
    expect(page.locator("#memory .panel:not([inert]) .note")).to_contain_text("Hemsedal")
    page.wait_for_timeout(400)
    page.screenshot(path=f"screens/{name}-conversations.png")
    swipe(page, -1, touch, vertical=True)
    level(page, 2, "memory")
    page.screenshot(path=f"screens/{name}-forget-everything.png")
    press("#memory .panel:not([inert]) button")
    press("#memory .sure")
    expect(page.locator("#memory .panel").first).to_contain_text("Tell me your name")
    assert gemini.notes == []

    swipe(page, -1, touch)
    at(9)
    chess(page, name, press, touch)

    swipe(page, -1, touch)
    at(10)
    capshots(page, name, press, touch)
    battle(page, name, press, touch)
    outbreak(page, name, press, touch)

    # The last widget leads back to the face, from both sides.
    swipe(page, -1, touch)
    at(0)
    swipe(page, 1, touch)
    at(10)
    page.keyboard.press("ArrowLeft")
    at(9)
    assert page.evaluate("spill") <= 0, page.evaluate("spill")
    press('#pages [aria-current=true]')
    press('[data-mood="Happy"]')
    at(0)
    # A tap beside the menu puts it away.
    page.touchscreen.tap(20, 20) if touch else page.mouse.click(20, 20)
    expect(page.locator("#menu")).to_be_hidden()
    assert page.evaluate("document.documentElement.scrollHeight <= innerHeight + 1")


# YouTube's script, with a player that only does as it is told.
FAKE_PLAYER = """window.YT = { Player: class {
    constructor(frame, { events }) {
        Object.assign(this, { events, at: 0, of: 754, id: new URL(frame.src).pathname.split('/').pop(), loaded: [] });
        window.tube = this;
        setTimeout(() => events.onReady({ target: this }));
    }
    getCurrentTime() { return this.at; }
    getDuration() { return this.of; }
    getVideoUrl() { return `https://www.youtube.com/watch?v=${this.id}`; }
    loadVideoById({ videoId, startSeconds }) { this.loaded.push([videoId, startSeconds]); this.id = videoId; this.at = startSeconds; }
    say(data) { this.events.onStateChange({ data, target: this }); }
} }; onYouTubeIframeAPIReady();"""


def watching(page, name, press, gemini):
    """The channels you follow, where you stopped, and the queue. Starts and ends with your saved videos."""
    tab = lambda label: press(f"#youtube nav >> text={label}")
    names = page.locator("#youtube .panel:not([inert]) .name")
    first = page.locator("#youtube .panel:not([inert]) .tiles button").first
    def more(label):
        first.click(button="right")
        page.wait_for_timeout(300)
        page.screenshot(path=f"screens/{name}-youtube-more.png")
        press(f"#more-video >> text={label}")
    # What YouTube told about the videos is not mixed with what you saved.
    assert all(set(video) <= {"id", "video", "list", "start", "name"} for video in page.evaluate("JSON.parse(localStorage['glint-youtube'])"))
    page.wait_for_timeout(400)
    page.screenshot(path=f"screens/{name}-youtube-saved.png")
    tab("New")
    press("#youtube .add")
    channel = page.locator("#follow input")
    for text, answer in (("vg.no", None), ("@nobody", "YouTube knows no @nobody")):
        channel.fill(text)
        press("#follow [value=add]")
        if answer:
            expect(page.locator("#follow p")).to_have_text(answer)
    channel.fill("https://www.youtube.com/@clockwork/videos")
    press("#follow [value=add]")
    expect(page.locator("#follow li span")).to_have_text(["Clockwork"])
    channel.fill("youtube.com/channel/UC" + "a" * 22)
    press("#follow [value=add]")
    expect(page.locator("#follow li span")).to_have_text(["Clockwork", "Slow Things"])
    page.wait_for_timeout(600)
    page.screenshot(path=f"screens/{name}-youtube-channels.png")
    # Unfollowing can be undone while the list is open.
    press("#follow li:first-child button")
    expect(names).to_have_count(2)
    press("#follow li:first-child button")
    press("#follow [value=cancel]")
    expect(names).to_have_text(["How a pendulum keeps time", "One hour of falling rain", "Honey, very slowly"])
    page.wait_for_timeout(500)
    page.screenshot(path=f"screens/{name}-youtube-new.png")
    fits = """() => [...document.querySelectorAll('#youtube .panel:not([inert]) .tiles button')].every(button => {
        const box = button.getBoundingClientRect(), stage = document.querySelector('#screen').getBoundingClientRect();
        return box.bottom <= stage.bottom + 1 && [...button.children].every(part => part.getBoundingClientRect().bottom <= box.bottom + 1); })"""
    assert page.evaluate(fits), "A video doesn't fit"
    # Stop in the middle, and go on from there.
    more("Add to queue")
    expect(page.locator("#hint")).to_have_text("Added to your queue")
    press("#youtube .panel:not([inert]) .tiles button:nth-child(3)")
    page.wait_for_function("window.tube?.id === 'fresh-00002'")
    page.wait_for_timeout(100)
    page.evaluate("Object.assign(tube, { at: 200, of: 412 })")
    page.screenshot(path=f"screens/{name}-video-next.png")
    press("#tv .shut")
    tab("Continue")
    expect(names).to_have_text(["Honey, very slowly"])
    expect(first).to_contain_text("4 min left")
    page.wait_for_timeout(500)
    page.screenshot(path=f"screens/{name}-youtube-continue.png")
    first.click()
    expect(page.locator(".tube iframe")).to_have_attribute("src", re.compile("fresh-00002.*start=197"))
    page.wait_for_function("window.tube.at === 0")
    page.wait_for_timeout(100)
    # At the end, the queue takes over in the same player.
    page.evaluate("tube.at = 412; tube.of = 412; tube.say(0)")
    assert page.evaluate("tube.loaded") == [["fresh-00000", 0]]
    expect(page.locator("#tv .next")).to_be_hidden()
    press("#tv .shut")
    expect(page.locator("#youtube .panel p")).to_have_text("Nothing to continue")
    tab("Queue")
    expect(page.locator("#youtube .panel p")).to_have_text("Hold a video to queue it")
    tab("New")
    more("Unfollow Clockwork")
    expect(names).to_have_text(["One hour of falling rain", "Honey, very slowly"])
    # New videos and names cost none of the day's searches.
    assert all("search" not in ask for ask in gemini.looked if "channels" in ask or "handle" in ask)
    tab("Saved")


def by_voice(page, name, press, gemini):
    """Gemini opens the views, reads them and changes the timer and the to-do list."""
    def call(tool, **args):
        call.count += 1
        ident = f"view-{call.count}"
        gemini.send(toolCall=dict(functionCalls=[dict(id=ident, name=tool, args=args)]))
        for _ in range(170):
            found = [answer for answer in gemini.answers if answer["id"] == ident]
            if found:
                assert list(found[0]) == ["id", "name", "response"], found
                return found[0]["response"]["result"]
            page.wait_for_timeout(50)
        raise AssertionError(f"No answer to {tool} {args}")
    call.count = 0

    def at(index, inner=None, widget=None):
        expect(page.locator("#pages button").nth(index)).to_have_attribute("aria-current", "true")
        if widget:
            level(page, inner, widget)

    gemini.mute = True
    press("#talk")
    expect(page.locator("#talk")).to_have_text("End talk")
    at(0)
    trains = call("open_view", view="trains")
    at(2, 0, "today")
    assert trains["from"] == "Jernbanetorget" and [each["line"] for each in trains["departures"]] == ["L2"], trains
    gemini.send(serverContent=dict(outputTranscription=dict(text="Neste tog til Ski går om halvannen time.")))
    expect(page.locator("#words p").last).to_contain_text("Neste tog")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-ask-trains.png")
    stop = call("open_view", view="departures")
    at(2, 2, "today")
    assert stop["from"] == "Oslo S" and stop["departures"][2]["cancelled"], stop
    today = call("open_view", view="today")
    at(2, 1, "today")
    assert today["weather"]["now"] == dict(text="Rain", temperature=2), today
    assert today["events_today"][0]["title"].startswith("Julaften") and "Pakke" in today["todos"], today
    call("open_view", view="face")
    at(0)
    brief = call("morning_brief")
    at(2, 1, "today")
    assert {each: brief[each] for each in today} == today, brief
    assert brief["next_departures"]["from"] == "Jernbanetorget" and brief["next_departures"]["departures"][0]["line"] == "L2", brief
    gemini.send(serverContent=dict(outputTranscription=dict(text=" God morgen, Steffen! Det er to grader og regn, og i dag er det julaften hos mormor og morfar.")))
    page.wait_for_timeout(1000)
    page.screenshot(path=f"screens/{name}-morning.png")
    assert "Kjøpe brød" in call("change_todo", action="add", text="Kjøpe brød")["todos"]
    assert "Pakke" not in call("change_todo", action="finish", text="pakke")["todos"]
    ahead = date.today() + timedelta(1)
    events = call("open_view", view="events", date=ahead.isoformat())
    at(1, 3, "clock")
    assert events["events"][0]["title"].startswith("Tannlege") and events["events"][0]["from"] == "10:00", events
    timer = call("set_timer", action="start", minutes=10)
    at(1, 0, "clock")
    assert timer["timer"] == "running" and timer["seconds_left"] == 600, timer
    expect(page.locator("#timer .drop")).to_have_attribute("aria-label", "Pause timer")
    gemini.send(serverContent=dict(outputTranscription=dict(text=" Ten minutes, starting now.")))
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-ask-timer.png")
    assert call("set_timer", action="stop")["timer"] == "off"
    builds = call("open_view", view="builds")
    at(7, 1, "github")
    assert [build["state"] for build in builds["builds"]] == ["running", "failure", "success", "success", "cancelled"], builds
    videos = call("find_videos", search="lava lamps")
    at(5)
    assert gemini.searches[-1] == "lava lamps" and videos["videos"][0] == "Lava lamps & liquid shapes, part 1", videos
    assert "problem" in call("delete_everything")
    # What you say in words is kept for the notes, but nothing from before you ask Glint to forget.
    gemini.send(serverContent=dict(inputTranscription=dict(text="Jeg heter Steffen, og jeg liker te.")))
    assert call("remember", text="Heter Steffen") == dict(saved=True, number=1)
    remembered = call("open_view", view="memory")
    at(8, 0, "memory")
    assert remembered["notes"] == [dict(number=1, text="Heter Steffen")], remembered
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-ask-memory.png")
    assert call("open_view", view="conversations") == dict(notes=[])
    at(8, 1, "memory")
    assert call("forget", numbers=[1]) == dict(forgotten=1) and "problem" in call("forget", numbers=[1])
    gemini.send(serverContent=dict(inputTranscription=dict(text="Jeg har en ")))
    gemini.send(serverContent=dict(inputTranscription=dict(text="katt.")))
    saved = call("change_reminder", action="add", text="Ringe pappa", time="23:59", date=ahead.isoformat())
    at(3, 0, "notes")
    assert saved["saved"]["time"] == "23:59" and saved["saved"]["day"].startswith(ahead.strftime("%A")), saved
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-ask-reminder.png")
    planned = call("plan_event", action="fill", title="Tannlege", date=ahead.isoformat(), time="10:00", place="Storgata 1")
    at(1, 3, "clock")
    assert not planned["saved"] and planned["form"]["from"] == "10:00" and planned["form"]["to"] == "11:00", planned
    expect(page.locator("#plan [name=title]")).to_have_value("Tannlege")
    # Correcting it by voice fills in the same form again.
    call("plan_event", action="fill", title="Tannlege", date=ahead.isoformat(), time="12:30", minutes=45)
    expect(page.locator("#plan [name=end]")).to_have_value("13:15")
    expect(page.locator("#plan [name=place]")).to_have_value("")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-ask-event.png")
    call("plan_event", action="cancel")
    expect(page.locator("#plan")).to_be_hidden()
    # With your own script at Google, a yes saves it, but not before you can have heard what it is.
    gemini.saves = "saved"
    assert "ask whether" in call("plan_event", action="fill", title="Frisør", date=ahead.isoformat(), time="07:00")["note"]
    assert "not said yes" in call("plan_event", action="save")["problem"]
    page.wait_for_timeout(2100)
    assert call("plan_event", action="save") == dict(saved=True)
    expect(page.locator("#plan")).to_be_hidden()
    assert gemini.saved[-1]["title"] == "Frisør" and gemini.saved[-1]["start"].endswith("00Z"), gemini.saved
    # It is in the list right away, although the private link doesn't have it yet.
    expect(page.locator(".agenda .event").first).to_contain_text("Frisør")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-saved-event.png")
    assert "time" in call("change_reminder", action="add", text="Ringe pappa")["problem"]
    assert "Ringe pappa" not in str(call("change_reminder", action="delete", text="pappa"))
    assert call("change_note", action="add", text="Wifi-ruteren står i boden") == dict(saved=True)
    at(3, 1, "notes")
    assert call("open_view", view="notes")["notes"][0] == "Wifi-ruteren står i boden"
    assert call("change_note", action="delete", text="boden") == dict(deleted="Wifi-ruteren står i boden")
    # Chess by voice: your move, Glint's answer, and what goes wrong.
    call("play_chess", action="new_game", level="Beginner", person_plays="white", sure=True)
    at(9)
    square = lambda where: page.locator(f"#chess .squares [aria-label^={where}]")
    said = call("play_chess", action="move", to="e4")
    assert said["their_move"] == "pawn from e2 to e4" and " to " in said["your_move"], said
    expect(square("e4")).to_have_attribute("aria-label", "e4, white pawn")
    # Gemini may send the same move once more. It was fine the first time, so it is fine now.
    again = call("play_chess", action="move", to="e4")
    assert again["played"] and "problem" not in again and again["your_move"] == said["your_move"], again
    answered = re.search(r"^(\w+) from \w\d to (\w\d)", said["your_move"])
    expect(square(answered[2])).to_have_attribute("aria-label", f"{answered[2]}, black {answered[1]}")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-chess-voice.png")
    wrong = call("play_chess", action="move", piece="rook", to="a5")
    assert "not allowed" in wrong["problem"] and wrong["their_rook_can_go"] == "nowhere", wrong
    assert "going on" in call("play_chess", action="new_game")["problem"]
    assert " to " in call("play_chess", action="hint")["hint"]
    assert call("play_chess", action="take_back")["turn"] == "the person"
    expect(square("e2")).to_have_attribute("aria-label", "e2, white pawn")
    assert "king e1" in call("open_view", view="chess")["board"]["white"]
    assert call("open_view", view="music") == dict(note="The music is controlled by touch only.")
    at(4)
    # A feeling beside a question is answered together with it, or Gemini may wait for it in silence.
    gemini.send(toolCall=dict(functionCalls=[dict(id="mood", name="show_feeling", args=dict(feeling="happy")),
                                             dict(id="both", name="open_view", args=dict(view="face"))]))
    at(0)
    page.wait_for_timeout(300)
    assert [answer["id"] for answer in gemini.answers][-2:] == ["both", "mood"] and gemini.answers[-1]["scheduling"] == "SILENT", gemini.answers[-2:]
    # A turn with nothing but a feeling asks Gemini to go on.
    gemini.send(toolCall=dict(functionCalls=[dict(id="alone", name="show_feeling", args=dict(feeling="happy"))]))
    gemini.send(serverContent=dict(turnComplete=True))
    page.wait_for_timeout(300)
    assert gemini.answers[-1]["id"] == "alone" and gemini.answers[-1]["scheduling"] == "WHEN_IDLE", gemini.answers[-2:]
    sound = dict(inlineData=dict(mimeType="audio/pcm;rate=24000", data=base64.b64encode(bytes(4800)).decode()))
    gemini.send(toolCall=dict(functionCalls=[dict(id="spoken", name="show_feeling", args=dict(feeling="happy"))]))
    gemini.send(serverContent=dict(modelTurn=dict(parts=[sound])))
    gemini.send(serverContent=dict(turnComplete=True))
    page.wait_for_timeout(300)
    assert gemini.answers[-1]["id"] == "spoken" and gemini.answers[-1]["scheduling"] == "SILENT", gemini.answers[-2:]
    # A video would talk to Glint, so playing one ends the conversation.
    call("find_videos", search="lava lamps")
    page.wait_for_timeout(1200)
    first = page.locator("#youtube .tiles button").first
    talks = len(gemini.conversations)
    first.click() if name == "desktop" else first.tap()
    expect(page.locator("#talk")).to_have_text("Talk")
    page.wait_for_timeout(300)
    assert len(gemini.conversations) == talks + 1, gemini.conversations
    assert gemini.conversations[-1]["conversation"][0] == dict(who="you", text="Jeg har en katt."), gemini.conversations[-1]
    press("#tv .shut")
    # After a goodbye, Glint has the last word and hangs up.
    press("#talk")
    expect(page.locator("#talk")).to_have_text("End talk")
    assert call("end_conversation")["ending"]
    expect(page.locator("#talk")).to_have_text("End talk")
    second = dict(inlineData=dict(mimeType="audio/pcm;rate=24000", data=base64.b64encode(bytes(48000)).decode()))
    gemini.send(serverContent=dict(modelTurn=dict(parts=[second])))
    gemini.send(serverContent=dict(turnComplete=True))
    page.wait_for_timeout(500)
    assert page.locator("#talk").inner_text() == "End talk", "The goodbye was cut off"
    expect(page.locator("#talk")).to_have_text("Talk", timeout=2000)
    assert "problem" not in page.locator("#hint").get_attribute("class")
    # A good night gets a brief about tomorrow. Talking over it goes on with the conversation.
    press("#talk")
    expect(page.locator("#talk")).to_have_text("End talk")
    brief = call("evening_brief", good_night=True)
    at(2, 1, "today")
    ahead = date.today() + timedelta(0 if datetime.now().hour < 4 else 1)
    assert brief["day"].startswith(ahead.strftime("%A")) and brief["weather"]["place"] == "Oslo S" and "night_mode" in brief, brief
    assert any(each["title"].startswith("Tannlege") for each in brief["events"]), brief
    gemini.send(serverContent=dict(modelTurn=dict(parts=[second])))
    gemini.send(serverContent=dict(interrupted=True))
    page.wait_for_timeout(1500)
    assert page.locator("#talk").inner_text() == "End talk" and page.locator("#night").is_hidden(), "It went to sleep while you talked"
    # Otherwise it goes to sleep once it has said good night.
    assert call("end_conversation", good_night=True)["ending"]
    gemini.send(serverContent=dict(modelTurn=dict(parts=[second])))
    gemini.send(serverContent=dict(turnComplete=True))
    page.wait_for_timeout(400)
    assert page.locator("#night").is_hidden(), "The good night was cut off"
    expect(page.locator("#night")).to_be_visible(timeout=3000)
    page.wait_for_timeout(1200)
    page.screenshot(path=f"screens/{name}-good-night.png")
    page.keyboard.press("Escape")
    expect(page.locator("#night")).to_be_hidden()
    expect(page.locator("#talk")).to_have_text("Talk")
    at(0)


def petting(page, name):
    """Stroking, resting a finger and many taps each have a reaction, and none of them turns the page or counts as a tap."""
    status, box = page.locator("#status"), page.locator("#screen").bounding_box()
    x, y, wide = box["x"] + box["width"] / 2, box["y"] + box["height"] * .45, min(90, box["width"] * .2)
    client = page.context.new_cdp_session(page) if name != "desktop" else None
    def finger(part, px=x, py=y):
        if client:
            client.send("Input.dispatchTouchEvent", dict(type=dict(down="touchStart", move="touchMove", up="touchEnd")[part],
                                                         touchPoints=[] if part == "up" else [dict(x=px, y=py)]))
        elif part == "move":
            page.mouse.move(px, py)
        else:
            if part == "down":
                page.mouse.move(px, py)
            getattr(page.mouse, part)()
    def rub(until):
        for i in range(400):
            finger("move", x + wide * math.sin(i * .35), y)
            page.wait_for_timeout(16)
            if status.inner_text() == until:
                return
        raise AssertionError(f"Stroking never led to {until}")
    def home():
        expect(page.locator("#pages [aria-current=true]")).to_have_attribute("aria-label", "Glint")
        assert page.locator("#chat").is_hidden() or "writing" not in (page.locator("body").get_attribute("class") or "")
    home()
    page.keyboard.press("Escape")
    expect(status).to_have_text("Classic")
    finger("down")
    rub("Content")
    page.wait_for_timeout(300)
    page.screenshot(path=f"screens/{name}-stroke.png")
    rub("Loving")
    finger("up")
    home()
    page.wait_for_function("!document.getElementById('screen').style.transform")
    page.screenshot(path=f"screens/{name}-love.png")
    expect(status).to_have_text("Classic", timeout=5000)
    finger("down", x + wide)
    page.wait_for_timeout(1300)
    page.screenshot(path=f"screens/{name}-hold.png")
    finger("up")
    page.wait_for_timeout(300)
    assert status.inner_text() == "Classic", "Resting a finger counted as a tap"
    page.evaluate("""async () => { for (let i = 0; i < 6; i++) { document.getElementById('touch').click(); await new Promise(done => setTimeout(done, 60)); } }""")
    expect(status).to_have_text("Dizzy")
    page.wait_for_timeout(1200)
    page.screenshot(path=f"screens/{name}-dizzy.png")
    expect(status).to_have_text("Classic", timeout=6000)
    follow(page)
    home()
    if client:
        client.detach()


def by_search(page, name, press, gemini):
    """Glint looks something up, and links to the pages with the answer, while you talk and while you write."""
    answer, sites = "Norge vant stafetten i går, foran Frankrike og Sverige.", ["nrk.no", "vg.no", "langrenn.com", "aftenposten.no"]
    strip, rows = page.locator("#found"), page.locator("#words .glint .found")
    gemini.mute = True
    def look(search):
        look.count += 1
        ident = f"look-{look.count}"
        gemini.send(toolCall=dict(functionCalls=[dict(id=ident, name="search_web", args=dict(search=search, news=True))]))
        for _ in range(100):
            found = [each for each in gemini.answers if each["id"] == ident]
            if found:
                return found[0]["response"]["result"]
            page.wait_for_timeout(50)
        raise AssertionError("No answer to the search")
    look.count = len(gemini.looks)
    def check(box):
        expect(box.locator("a")).to_have_text(sites)
        first = box.locator("a").first
        assert first.get_attribute("href") == "https://www.nrk.no/sport/0" and first.get_attribute("target") == "_blank" and "noopener" in first.get_attribute("rel")
        first.click(trial=True)  # Nothing lies on top of it.
    press("#talk")
    expect(page.locator("#talk")).to_have_text("End talk")
    gemini.send(serverContent=dict(inputTranscription=dict(text="Hvem vant stafetten i går?")))
    # It can say something before it searches. The links stay with the answer.
    gemini.send(serverContent=dict(outputTranscription=dict(text="La meg sjekke."), turnComplete=True))
    expect(page.locator("#words p").last).to_have_text("La meg sjekke.")
    result = look("skiskyting stafett resultat")
    assert result["results"][0] == dict(title="www.nrk.no", site="www.nrk.no", text="Norge vant stafetten."), result
    expect(strip).to_be_hidden()
    gemini.send(serverContent=dict(outputTranscription=dict(text=answer), turnComplete=True))
    check(strip)
    expect(rows.first).to_be_hidden()
    page.wait_for_timeout(900)
    page.screenshot(path=f"screens/{name}-search-talk.png")
    row, line = strip.bounding_box(), page.locator("#words").bounding_box()
    assert row["y"] + row["height"] <= line["y"] + 1, (row, line)
    press("#subtitles")
    page.wait_for_timeout(900)
    check(strip)
    press("#subtitles")
    # What you say next has nothing to do with it.
    gemini.send(serverContent=dict(inputTranscription=dict(text="Takk!")))
    expect(strip).to_be_hidden()
    gemini.send(serverContent=dict(outputTranscription=dict(text="Bare hyggelig!"), turnComplete=True))
    expect(page.locator("#words p").last).to_have_text("Bare hyggelig!")
    assert "used up" in look("too many")["problem"]
    gemini.send(serverContent=dict(outputTranscription=dict(text=" Jeg får ikke søkt nå."), turnComplete=True))
    expect(page.locator("#words p").last).to_contain_text("ikke søkt")
    expect(strip).to_be_hidden()
    press("#talk")
    expect(page.locator("#talk")).to_have_text("Talk")
    press("#pen")
    page.locator("#write input").fill("Hvem vant stafetten i går?")
    page.keyboard.press("Enter")
    page.wait_for_timeout(400)
    look("skiskyting stafett resultat")
    for part in (answer[:20], answer[20:]):
        gemini.send(serverContent=dict(outputTranscription=dict(text=part)))
    gemini.send(serverContent=dict(turnComplete=True))
    expect(page.locator("#words .glint").last).to_contain_text(answer)
    # The one from before is still there.
    expect(rows).to_have_count(2)
    check(rows.last)
    page.wait_for_timeout(900)
    page.screenshot(path=f"screens/{name}-search-write.png")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    press("#leave")
    expect(page.locator("#write")).to_be_hidden()
    page.wait_for_timeout(500)


def ordering(page, name, press, gemini):
    """You choose the pages and their order. A hidden page still opens when something needs it."""
    touch = name != "desktop"
    def dots():
        return [dot.get_attribute("aria-label") for dot in page.locator("#pages button").all()]
    def here(label):
        expect(page.locator("#pages [aria-current=true]")).to_have_attribute("aria-label", label)
    def chosen():
        return page.locator("#arrange li").evaluate_all("rows => rows.map(row => row.dataset.page)")
    def drag(row, onto):
        a, b = (page.locator(f"#arrange li[data-page={each}] button").bounding_box() for each in (row, onto))
        x, y, end = a["x"] + a["width"] / 2, a["y"] + a["height"] / 2, b["y"] + b["height"] / 2
        steps = [(x, y + (end - y) * i / 10) for i in range(11)]
        if touch:
            client = page.context.new_cdp_session(page)
            for i, (px, py) in enumerate(steps):
                client.send("Input.dispatchTouchEvent", dict(type="touchMove" if i else "touchStart", touchPoints=[dict(x=px, y=py)]))
                page.wait_for_timeout(30)
            page.screenshot(path=f"screens/{name}-pages-drag.png")
            client.send("Input.dispatchTouchEvent", dict(type="touchEnd", touchPoints=[]))
            client.detach()
        else:
            page.mouse.move(*steps[0])
            page.mouse.down()
            for step in steps:
                page.mouse.move(*step)
                page.wait_for_timeout(30)
            page.screenshot(path=f"screens/{name}-pages-drag.png")
            page.mouse.up()
    usual = dots()
    assert len(usual) == 11, usual
    here("Glint")
    press("#pages [aria-current=true]")
    press("#setup")
    press("#sort")
    dialog = page.locator("#arrange")
    expect(dialog).to_be_visible()
    page.wait_for_timeout(900)
    page.screenshot(path=f"screens/{name}-pages.png")
    drag("today", "clock")
    page.wait_for_timeout(600)
    assert chosen()[:3] == ["today", "clock", "notes"], chosen()
    # The arrow keys do the same.
    page.locator("#arrange li[data-page=chess] button").focus()
    page.keyboard.press("ArrowUp")
    assert chosen()[-3:] == ["chess", "memory", "capshots"], chosen()
    assert page.evaluate("document.activeElement.closest('li').dataset.page") == "chess"
    for hidden in ("github", "youtube", "memory", "music", "shortcuts", "capshots"):
        press(f"#arrange li[data-page={hidden}] input")
    page.wait_for_timeout(500)
    page.screenshot(path=f"screens/{name}-pages-chosen.png")
    press("#arrange [value=done]")
    expect(dialog).to_be_hidden()
    press("#settings .actions button")
    expect(page.locator("#settings")).to_be_hidden()
    mine = ["Glint", "Today", "Clock", "Reminders and notes", "Chess"]
    assert dots() == mine, dots()
    page.keyboard.press("Escape")
    expect(page.locator("#menu")).to_be_hidden()
    for label in mine[1:] + ["Glint"]:
        swipe(page, -1, touch)
        here(label)
        page.wait_for_timeout(500)
    follow(page)
    # Your choice is still there after a reload.
    page.reload()
    page.wait_for_selector("#status:text-is('Classic')", timeout=60000)
    assert dots() == mine, dots()
    # Glint can open a hidden page, which leaves when you do.
    gemini.mute = True
    press("#talk")
    expect(page.locator("#talk")).to_have_text("End talk")
    gemini.send(toolCall=dict(functionCalls=[dict(id="hidden", name="open_view", args=dict(view="github"))]))
    here("GitHub")
    assert dots() == ["Glint", "GitHub", *mine[1:]], dots()
    expect(page.locator("#pages [aria-label=GitHub]")).to_be_enabled()
    follow(page)
    press("#talk")
    expect(page.locator("#talk")).to_have_text("Talk")
    gemini.mute = False
    if page.locator("#pages [aria-current=true]").get_attribute("aria-label") == "GitHub":
        page.keyboard.press("ArrowRight")
        here("Today")
    expect(page.locator("#pages button")).to_have_count(5)
    assert dots() == mine, dots()
    # With every page hidden, there is only the face, and nowhere to swipe.
    page.keyboard.press("p")
    for hidden in ("today", "clock", "notes", "chess"):
        press(f"#arrange li[data-page={hidden}] input")
    press("#arrange [value=done]")
    expect(dialog).to_be_hidden()
    if page.locator("#pages button").count() > 1:
        page.keyboard.press("ArrowRight")
    here("Glint")
    expect(page.locator("#pages button")).to_have_count(1)
    swipe(page, -1, touch)
    here("Glint")
    page.wait_for_timeout(500)
    follow(page)
    page.screenshot(path=f"screens/{name}-one-page.png")
    page.keyboard.press("p")
    press("#arrange [value=reset]")
    page.keyboard.press("Escape")
    expect(dialog).to_be_hidden()
    assert dots() == usual, dots()


def settling(page, name, press, gemini):
    """Everything you can set is in one place, which tells how each connection is doing."""
    dialog = page.locator("#settings")
    row = lambda id: page.locator(f"#settings [data-link={id}]")
    def shows(id, state, words, button=None):
        expect(row(id)).to_have_attribute("data-state", state)
        expect(row(id).locator("span")).to_have_text(words)
        if button:
            expect(row(id).locator("button")).to_have_text(button)
        else:
            expect(row(id).locator("button")).to_be_hidden()
    before = page.evaluate("JSON.stringify(Object.entries(localStorage))")
    linked, sessions, computer = gemini.linked, gemini.sessions, gemini.computer
    gemini.linked, gemini.sessions, gemini.computer = True, [], False
    gemini.session("one", "claude", "Glint", "working")
    page.evaluate("""for (const key of ['glint-passcode', 'glint-github', 'glint-youtube-search', 'glint-spotify']) localStorage.removeItem(key)""")
    page.reload()
    page.wait_for_selector("#status:text-is('Classic')", timeout=60000)
    press("#pages [aria-current=true]")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-menu-settings.png")
    press("#setup")
    expect(dialog).to_be_visible()
    for id in ("calendars", "github", "youtube", "agents"):
        shows(id, "none", "Needs the passcode", "Connect")
    shows("spotify", "none", "Not connected", "Connect")
    page.wait_for_timeout(900)
    page.screenshot(path=f"screens/{name}-settings-empty.png")
    assert dialog.evaluate("each => each.scrollWidth <= each.clientWidth && each.getBoundingClientRect().top >= 0 && each.getBoundingClientRect().bottom <= innerHeight")
    # Only a passcode that works is kept.
    form = page.locator("#settings [data-passcode]")
    form.locator("input").fill("wrong")
    press("#settings [data-edit] button")
    expect(form.locator("p")).to_have_text("That passcode didn’t work.")
    assert page.evaluate("localStorage.getItem('glint-passcode')") is None
    form.locator("input").fill("sparkle")
    press("#settings [data-edit] button")
    expect(form.locator("p")).to_have_text("Saved on this device.")
    shows("calendars", "good", "Google and Outlook")
    shows("youtube", "good", "Ready")
    shows("agents", "good", "1 session")
    shows("github", "none", "Not connected", "Connect")
    # A connection's own dialog opens on top, and the row knows afterwards.
    press("#settings [data-link=github] button")
    expect(page.locator("#connect-github")).to_be_visible()
    press("#connect-github [value=show]")
    shows("github", "good", "steffhe")
    # The switches are the same ones as elsewhere.
    for box, button in (("subtitles", "#subtitles"), ("moving", "#motion"), ("alerts", "#bell"), ("aloud", "#aloud")):
        was = page.locator(button).get_attribute("aria-pressed")
        assert page.locator(f"#settings [name={box}]").is_checked() == (was == "true"), box
        for pressed in ({"true": "false", "false": "true"}[was], was):
            press(f"#settings [name={box}]")
            expect(page.locator(button)).to_have_attribute("aria-pressed", pressed)
    page.wait_for_timeout(700)
    dialog.evaluate("each => each.scrollTop = 0")
    page.screenshot(path=f"screens/{name}-settings.png")
    dialog.evaluate("each => each.scrollTop = each.scrollHeight")
    page.screenshot(path=f"screens/{name}-settings-end.png")
    press("#settings .actions button")
    expect(dialog).to_be_hidden()
    page.keyboard.press("Escape")
    # Removing the passcode takes two taps, and closes everything it opened.
    page.keyboard.press(",")
    expect(dialog).to_be_visible()
    press("#settings [data-remove]")
    expect(page.locator("#settings [data-remove]")).to_have_text("Tap again to remove")
    assert page.evaluate("localStorage.getItem('glint-passcode')") == "sparkle"
    with page.expect_navigation():
        press("#settings [data-remove]")
    page.wait_for_selector("#status:text-is('Classic')", timeout=60000)
    assert page.evaluate("['glint-passcode', 'glint-github', 'glint-youtube-search'].every(key => localStorage.getItem(key) === null)")
    gemini.linked, gemini.sessions, gemini.computer = linked, sessions, computer
    page.evaluate("saved => { localStorage.clear(); for (const [key, value] of JSON.parse(saved)) localStorage.setItem(key, value); }", before)
    page.reload()
    page.wait_for_selector("#status:text-is('Classic')", timeout=60000)


def by_name(page, name, press, gemini):
    """The real speech model hears "Hey Glint", and nothing leaves the page before that."""
    # Both are computer voices, made with Piper (LibriTTS-R and VCTK, CC BY 4.0, and the Norwegian Talesyntese).
    sounds = [base64.b64encode((Path(__file__).parent / "sounds" / f"{each}.wav").read_bytes()).decode() for each in ("other-talk", "hey-glint")]
    page.evaluate("""() => { const context = new AudioContext(), media = navigator.mediaDevices, ask = media.getUserMedia.bind(media);
        window.ask = ask; window.live = [];
        media.getUserMedia = async () => { const to = context.createMediaStreamDestination(); live.push(to); return to.stream; };
        window.speak = async text => { const bytes = Uint8Array.from(atob(text), c => c.charCodeAt(0)), from = context.createBufferSource();
            from.buffer = await context.decodeAudioData(bytes.buffer); live.forEach(to => from.connect(to)); from.start();
            await new Promise(done => from.onended = done); }; }""")
    talk, hint = page.locator("#talk"), page.locator("#hint")
    gemini.mute, heard, asked = True, gemini.heard, len(gemini.asked)
    press("#pages [aria-current=true]")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-hey.png")
    press("#hey")
    expect(page.locator("#hey")).to_have_attribute("aria-pressed", "true")
    expect(hint).to_contain_text("Say “Hey Glint”", timeout=30000)
    page.keyboard.press("Escape")
    page.evaluate("text => speak(text)", sounds[0])
    page.wait_for_timeout(1500)
    assert talk.inner_text() == "Talk" and gemini.heard == heard and len(gemini.asked) == asked, "Something else started it"
    # What follows the name comes along, although the connection isn't there yet.
    gemini.loud = 0
    page.evaluate("text => { speak(text); }", sounds[1])
    expect(talk).to_have_text("End talk", timeout=8000)
    page.wait_for_timeout(500)
    assert len(gemini.asked) == asked + 1 and gemini.loud > 4, (len(gemini.asked) - asked, gemini.loud)
    press("#talk")
    expect(talk).to_have_text("Talk")
    # It listens again afterwards, until it is switched off.
    page.wait_for_function("live.at(-1).stream.getTracks()[0].readyState === 'live'")
    press("#pages [aria-current=true]")
    press("#hey")
    expect(page.locator("#hey")).to_have_attribute("aria-pressed", "false")
    assert page.evaluate("live.every(to => to.stream.getTracks().every(track => track.readyState === 'ended'))")
    page.keyboard.press("Escape")
    page.evaluate("() => { navigator.mediaDevices.getUserMedia = ask; }")


def unheard(page, name, press):
    """A microphone without any sound is named, and you can choose another one."""
    page.evaluate("""() => { const context = new AudioContext(), media = navigator.mediaDevices, ask = media.getUserMedia.bind(media), list = media.enumerateDevices.bind(media);
        window.wanted = []; window.tone = null; window.restore = () => { media.getUserMedia = ask; media.enumerateDevices = list; };
        media.enumerateDevices = async () => [['default', 'Default - Headset (Quiet)'], ['a', 'Headset (Quiet)'], ['b', 'Webcam (Loud) (046d:0825)']]
            .map(([deviceId, label]) => ({ kind: 'audioinput', deviceId, label }));
        media.getUserMedia = async ({ audio }) => { const id = audio.deviceId?.exact ?? 'a', to = context.createMediaStreamDestination(); wanted.push(id);
            if (id === 'b') { const from = context.createOscillator(); from.connect(to); from.start(); }
            Object.defineProperty(to.stream.getAudioTracks()[0], 'label', { value: id === 'a' ? 'Default - Headset (Quiet)' : 'Webcam (Loud)' });
            return to.stream; }; }""")
    hint, talk = page.locator("#hint"), page.locator("#talk")
    silent = "No sound from Headset (Quiet). Is it muted? You can choose another in Settings."
    press("#talk")
    expect(talk).to_have_text("End talk")
    expect(hint).to_have_text(silent, timeout=9000)
    assert page.locator("#hint").is_visible()
    page.screenshot(path=f"screens/{name}-silent.png")
    # Another one takes over in the middle of the conversation.
    page.keyboard.press(",")
    pick = page.locator("#settings [name=mic]")
    expect(pick.locator("option")).to_have_text(["Your browser’s choice", "Headset (Quiet)", "Webcam (Loud)"])
    pick.scroll_into_view_if_needed()
    page.screenshot(path=f"screens/{name}-microphones.png")
    pick.select_option("b")
    page.wait_for_function("wanted.join() === 'a,b'")
    expect(hint).to_have_text("Listening to Webcam (Loud) now")
    press("#settings .actions button")
    expect(page.locator("#status")).to_have_text("Listening", timeout=8000)
    press("#talk")
    expect(talk).to_have_text("Talk")
    # Your choice is kept, and "Hey Glint" uses it too.
    page.keyboard.press("h")
    expect(hint).to_contain_text("Say “Hey Glint”", timeout=30000)
    assert page.evaluate("wanted.join()") == "a,b,b"
    page.keyboard.press(",")
    expect(pick).to_have_value("b")
    pick.select_option("")
    press("#settings .actions button")
    expect(hint).to_have_text(silent, timeout=30000)
    page.keyboard.press(",")
    pick.select_option("b")
    press("#settings .actions button")
    expect(hint).to_contain_text("Say “Hey Glint”", timeout=30000)
    page.evaluate("localStorage.removeItem('glint-mic')")
    page.keyboard.press("h")
    page.evaluate("restore()")


def echoing(page, name, press, gemini):
    """Glint's own voice comes back from the speakers. It must not take that for you, but still hear you talk over it."""
    page.evaluate("""() => { const media = navigator.mediaDevices, ask = media.getUserMedia, connect = AudioNode.prototype.connect; let room;
        AudioNode.prototype.connect = function (to, ...more) {
            if (to instanceof AudioDestinationNode) { const { context } = this, air = context.createDelay(1), level = context.createGain();
                room = context.createMediaStreamDestination(); air.delayTime.value = .12; level.gain.value = .4;
                connect.call(this, air); connect.call(air, level); connect.call(level, room); }
            return connect.call(this, to, ...more); };
        media.getUserMedia = async () => room.stream;
        window.interrupt = () => { const you = room.context.createOscillator(); connect.call(you, room); you.start(); you.stop(room.context.currentTime + 1); };
        window.restore = () => { media.getUserMedia = ask; AudioNode.prototype.connect = connect; }; }""")
    talk = page.locator("#talk")
    gemini.mute = True
    press("#talk")
    expect(talk).to_have_text("End talk")
    page.wait_for_timeout(500)
    # Four seconds of something that rises and falls like a voice.
    sound = struct.pack("<96000h", *(int(9000 * (.55 + .45 * math.sin(i / 1900)) * math.sin(i / 9)) for i in range(96000)))
    gemini.loud = 0
    gemini.send(serverContent=dict(modelTurn=dict(parts=[dict(inlineData=dict(mimeType="audio/pcm;rate=24000", data=base64.b64encode(sound).decode()))])))
    page.wait_for_timeout(2300)
    assert gemini.loud == 0, f"Glint heard itself {gemini.loud} times"
    page.evaluate("interrupt()")
    page.wait_for_timeout(1000)
    assert gemini.loud > 5, f"Only {gemini.loud} pieces of you got through"
    press("#talk")
    expect(talk).to_have_text("Talk")
    page.evaluate("restore()")
    gemini.mute = False


def by_camera(page, name, press, gemini):
    """The camera opens with a tap or by voice, sends pictures only while you speak, and closes with the conversation."""
    sight, look, hint = page.locator("#sight"), page.locator("#look"), page.locator("#hint")
    live = lambda: page.evaluate("document.querySelector('#sight video').srcObject?.active ?? false")
    def settled():
        page.wait_for_timeout(900)
        stage, shown, face = (page.locator(each).bounding_box() for each in ("#stage", "#sight", "#screen"))
        assert shown["x"] >= 0 and shown["x"] + shown["width"] <= stage["width"] + 1, (shown, stage)
        assert shown["y"] >= stage["y"] and shown["y"] + shown["height"] <= stage["y"] + stage["height"] + 1, (shown, stage)
        assert face["x"] + face["width"] <= shown["x"] + 1 or face["y"] + face["height"] <= shown["y"] + 1, "The camera covers Glint"
        assert page.evaluate("document.documentElement.scrollHeight <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth")
        assert page.evaluate("""[...document.querySelectorAll('footer .actions button')].every(each => { const box = each.getBoundingClientRect();
            return !box.width || box.left >= 0 && box.right <= innerWidth && each.scrollWidth <= each.clientWidth + 1; })"""), "The buttons don't fit"
        return shown
    gemini.mute = True
    gemini.pictures.clear()
    # When each one is taken. The first can be slow to encode, so they may arrive closer together.
    page.evaluate("""() => { const taken = window.taken = [], { toBlob } = HTMLCanvasElement.prototype;
        HTMLCanvasElement.prototype.toBlob = function (...how) { taken.push(performance.now()); return toBlob.apply(this, how); }; }""")
    whole = page.locator("#screen").bounding_box()
    # One tap starts the conversation too.
    press("#look")
    expect(page.locator("#talk")).to_have_text("End talk")
    expect(sight).to_be_visible()
    expect(hint).to_contain_text("Google Gemini sees it")
    shown = settled()
    page.wait_for_function("document.querySelector('#status').textContent === 'Listening'", timeout=10000)
    page.wait_for_timeout(1700)
    page.screenshot(path=f"screens/{name}-camera.png")
    page.wait_for_timeout(2500)
    assert 2 <= len(gemini.pictures) <= 5, len(gemini.pictures)
    times = page.evaluate("taken")
    assert all(b - a > 900 for a, b in zip(times, times[1:])), times
    # Gemini gets the same cut that you see.
    width, height = page.evaluate("""async data => { const picture = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob());
        return [picture.width, picture.height]; }""", base64.b64encode(gemini.pictures[0][1]).decode())
    assert max(width, height) <= 1024 and abs(width / height - shown["width"] / shown["height"]) < .02, (width, height, shown)
    Path(f"screens/{name}-picture.jpg").write_bytes(gemini.pictures[0][1])
    gemini.send(serverContent=dict(inputTranscription=dict(text="Hva slags plante er dette?")))
    gemini.send(serverContent=dict(outputTranscription=dict(text="Det ser ut som en monstera. Den vil ha lyst, men ikke direkte sol.")))
    page.wait_for_timeout(300)
    page.screenshot(path=f"screens/{name}-camera-answer.png")
    press("#sight .shut")
    expect(sight).to_be_hidden()
    assert not live() and page.locator("#talk").text_content() == "End talk"
    page.wait_for_timeout(900)
    before = len(gemini.pictures)
    page.wait_for_function("document.querySelector('#status').textContent === 'Listening'", timeout=10000)
    page.wait_for_timeout(700)
    assert len(gemini.pictures) == before, "A picture was sent after the camera closed"
    # By voice, the first picture is there before Gemini hears that the camera is open.
    def ask(ident, action):
        gemini.send(toolCall=dict(functionCalls=[dict(id=ident, name="use_camera", args=dict(action=action))]))
        for _ in range(120):
            page.wait_for_timeout(50)
            if gemini.answers and gemini.answers[-1]["id"] == ident:
                return gemini.answers[-1]["response"]["result"]
        raise AssertionError("No answer about the camera")
    assert ask("camera-1", "open")["opened"] and len(gemini.pictures) > before
    expect(sight).to_be_visible()
    # Writing takes its place, and the camera takes writing's.
    if name != "landscape":
        press("#pen")
        expect(sight).to_be_hidden()
        assert not live()
        press("#look")
        expect(sight).to_be_visible()
        expect(page.locator("#write")).to_be_hidden()
    assert ask("camera-2", "close") == dict(closed=True)
    expect(sight).to_be_hidden()
    page.evaluate("""() => { const media = navigator.mediaDevices, ask = window.open_camera = media.getUserMedia.bind(media);
        media.getUserMedia = want => want.video ? Promise.reject(new DOMException('', 'NotAllowedError')) : ask(want); }""")
    press("#look")
    expect(hint).to_contain_text("Camera blocked")
    expect(page.locator("#talk")).to_have_text("End talk")
    page.evaluate("() => { navigator.mediaDevices.getUserMedia = open_camera; }")
    press("#look")
    expect(sight).to_be_visible()
    press("#talk")
    expect(page.locator("#talk")).to_have_text("Talk")
    expect(sight).to_be_hidden()
    assert not live()
    page.wait_for_timeout(900)
    assert page.locator("#screen").bounding_box() == whole


def in_writing(page, name, press, gemini):
    """A written conversation needs no microphone and makes no sound, and Talk carries it on."""
    page.evaluate("""() => { window.microphones = 0; const media = navigator.mediaDevices, ask = media.getUserMedia.bind(media);
        media.getUserMedia = (...all) => { microphones++; return ask(...all); }; }""")
    lines, box = page.locator("#words p"), page.locator("#write input")
    press('#pages [aria-label="Today"]')
    page.wait_for_timeout(900)
    press("#pen")
    expect(box).to_be_focused()
    page.wait_for_timeout(900)
    assert page.evaluate("[...document.querySelectorAll('#write button')].every(each => { const box = each.getBoundingClientRect(); return box.width && box.right <= innerWidth - 10 && box.bottom <= innerHeight; })")
    page.evaluate("localStorage.removeItem('glint-passcode')")
    box.fill("Når går neste tog?")
    page.keyboard.press("Enter")
    expect(page.locator("#ask h2")).to_have_text("Write to Glint")
    press("#ask [value=cancel]")
    expect(box).to_have_value("Når går neste tog?")  # Nothing you wrote is lost.
    press("#write .primary")
    page.locator("#passcode").fill("sparkle")
    gemini.written.clear()
    press("#ask .primary")
    expect(lines.last).to_have_text("Når går neste tog?")
    expect(page.locator("#status")).to_have_text("Thinking")
    page.wait_for_timeout(400)
    assert gemini.written == ["Når går neste tog?"], gemini.written
    sound = dict(inlineData=dict(mimeType="audio/pcm;rate=24000", data=base64.b64encode(bytes(4800)).decode()))
    answer = "Neste tog til Ski går klokka 10.42 fra Jernbanetorget. Det er i rute, så du har god tid til en kopp kaffe først."
    for part in (answer[:40], answer[40:]):
        gemini.send(serverContent=dict(modelTurn=dict(parts=[sound]), outputTranscription=dict(text=part)))
    gemini.send(serverContent=dict(turnComplete=True))
    expect(lines.last).to_have_text(answer)
    expect(page.locator("#status")).to_have_text("Speaking")
    page.wait_for_timeout(800)
    page.screenshot(path=f"screens/{name}-write.png")
    expect(page.locator("#status")).to_have_text("Classic", timeout=5000)
    for index in range(4):
        box.fill(f"m1 fd {index}")  # Not shortcut keys either.
        page.keyboard.press("Enter")
        gemini.send(serverContent=dict(outputTranscription=dict(text=" Kos deg! " * 12)))
        gemini.send(serverContent=dict(turnComplete=True))
        page.wait_for_timeout(100)
    expect(page.locator("#motion")).to_have_attribute("aria-pressed", "true")
    assert page.evaluate("() => { const w = document.getElementById('words'); return w.scrollHeight > w.clientHeight && w.scrollTop + w.clientHeight >= w.scrollHeight - 2; }")
    page.screenshot(path=f"screens/{name}-write-long.png")
    # The view keeps a place of its own beside the conversation, or above it on a tall screen.
    text, view = (page.locator(at).bounding_box() for at in ("#words", "#widgets"))
    assert view["y"] + view["height"] <= text["y"] + 1 if name == "phone" else view["x"] + view["width"] <= text["x"] + 1, (view, text)
    assert page.evaluate("microphones") == 0 and page.locator("#talk").text_content().strip() == "Talk"
    # Read aloud, the mouth follows the sound for as long as it lasts.
    press("#aloud")
    box.fill("Les det høyt")
    page.keyboard.press("Enter")
    tone = struct.pack("<24000h", *(int(9000 * math.sin(i / 9)) for i in range(24000)))
    gemini.send(serverContent=dict(modelTurn=dict(parts=[dict(inlineData=dict(mimeType="audio/pcm;rate=24000", data=base64.b64encode(tone).decode()))]),
                                   outputTranscription=dict(text="Neste tog går snart.")))
    gemini.send(serverContent=dict(turnComplete=True))
    expect(lines.last).to_have_text("Neste tog går snart.")
    expect(page.locator("#status")).to_have_text("Speaking")
    expect(page.locator("#status")).to_have_text("Classic", timeout=3000)
    # Gemini may open a view and then end its turn without a word. Glint asks again, once.
    box.fill("Når går neste tog?")
    page.keyboard.press("Enter")
    gemini.send(toolCall=dict(functionCalls=[dict(id="quiet", name="open_view", args=dict(view="trains"))]))
    page.wait_for_timeout(1000)
    assert gemini.answers[-1]["id"] == "quiet", gemini.answers[-1]
    gemini.send(serverContent=dict(turnComplete=True))
    page.wait_for_timeout(1500)
    assert gemini.written[-1] == "Når går neste tog?", gemini.written
    page.wait_for_timeout(1500)
    assert gemini.written[-1].startswith("(A note from the page"), gemini.written
    expect(lines.last).to_have_text("Når går neste tog?")
    asked = len(gemini.written)
    gemini.send(serverContent=dict(modelTurn=dict(parts=[dict(inlineData=dict(mimeType="audio/pcm;rate=24000", data=base64.b64encode(tone).decode()))]),
                                   outputTranscription=dict(text="Neste tog går klokka 10.42.")))
    gemini.send(serverContent=dict(turnComplete=True))
    expect(lines.last).to_have_text("Neste tog går klokka 10.42.")
    page.wait_for_timeout(6500)
    assert len(gemini.written) == asked, gemini.written
    assert page.evaluate("microphones") == 0
    press("#aloud")
    if name == "landscape":
        press("#leave")
        expect(page.locator("#write")).to_be_hidden()
    # Going on by voice keeps the memory, and typing still works while talking.
    press("#talk")
    expect(page.locator("#talk")).to_have_text("End talk")
    assert page.evaluate("microphones") == 1 and gemini.asked[-1].get("handle"), gemini.asked[-1]
    written = gemini.conversations[-1]
    assert written["conversation"][0] == dict(who="you", text="\nNår går neste tog?") and written["conversation"][1]["text"].startswith("Neste tog til Ski"), written
    press("#pen") if name == "landscape" else None
    box.fill("Og hva med i morgen?")
    page.keyboard.press("Enter")
    page.wait_for_timeout(300)
    assert gemini.written[-1] == "Og hva med i morgen?"
    page.keyboard.press("Escape")
    expect(page.locator("#write")).to_be_hidden()
    expect(page.locator("#talk")).to_have_text("End talk")
    gemini.send(serverContent=dict(outputTranscription=dict(text=" ".join(["I morgen går det første toget litt over fem på morgenen, og så to ganger i timen."] * 3))))
    expect(page.locator("#words")).to_be_visible()
    page.wait_for_timeout(1000)
    page.screenshot(path=f"screens/{name}-subtitles-long.png")
    press("#subtitles")
    expect(page.locator("#words")).to_be_hidden()
    press("#subtitles")
    expect(page.locator("#words")).to_be_visible()
    press("#window")
    page.wait_for_timeout(1000)
    page.screenshot(path=f"screens/{name}-subtitles-bare.png")
    # Face only has the conversation too. A swipe on the face opens and closes it.
    touch = name != "desktop"
    page.keyboard.press("t")
    expect(page.locator("#words")).to_be_hidden()
    whole = page.locator("#screen").bounding_box()
    swipe(page, -1, touch, vertical=True)
    expect(page.locator("#write")).to_be_visible()
    page.wait_for_timeout(900)
    page.screenshot(path=f"screens/{name}-write-bare.png")
    aside, chat = page.locator("#screen").bounding_box(), page.locator("#chat").bounding_box()
    assert aside["height"] < whole["height"] / 2 and chat["y"] >= aside["height"] if name == "phone" else aside["width"] < whole["width"] / 2 and chat["x"] >= aside["width"], (aside, chat)
    box.fill("Hei")
    press("#write .primary")
    page.wait_for_timeout(300)
    assert gemini.written[-1] == "Hei"
    gemini.send(serverContent=dict(outputTranscription=dict(text="Hei på deg!"), turnComplete=True))
    expect(lines.last).to_have_text("Hei på deg!")
    swipe(page, 1, touch, vertical=True)
    expect(page.locator("#write")).to_be_hidden()
    page.wait_for_timeout(900)
    assert page.locator("#screen").bounding_box() == whole
    press("#exit")
    assert page.evaluate("document.documentElement.scrollHeight <= innerHeight + 1")


def by_itself(page, name, press, gemini):
    """What Glint tells you without being asked."""
    notice, status = page.locator("#notice button"), page.locator("#status")
    travel = FakeTravel(page)
    skip = lambda minutes: page.evaluate("ahead => { const now = Date.now; Date.now = () => now() + ahead; }", minutes * 60000)
    def rested():
        """Glint only reacts with its face when you have left it alone for a while."""
        page.wait_for_timeout(8200)
    # The builds that had failed when Glint first looked are not news.
    gemini.linked = True
    page.reload()
    expect(status).to_have_text("Classic", timeout=60000)
    page.wait_for_function("JSON.parse(localStorage['glint-told'] ?? '{}').builds")
    expect(notice).to_be_hidden()
    expect(page.locator("#bell")).to_have_attribute("aria-pressed", "true")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    rested()
    gemini.failed = True
    skip(3)
    expect(notice).to_have_text("Build failedGlint")
    expect(status).to_have_text("Classic")
    page.wait_for_timeout(1500)
    # The star lands in the alert.
    page.wait_for_function("""() => { const icon = document.querySelector('#notice i').getBoundingClientRect(), at = star();
        return Math.hypot(at.x - icon.x - icon.width / 2, at.y - icon.y - icon.height / 2) < 2; }""")
    page.screenshot(path=f"screens/{name}-alert-build.png")
    press("#notice button")
    expect(notice).to_be_hidden()
    level(page, 1, "github")
    follow(page)
    # The next one passes, and the star celebrates.
    gemini.passed = True
    skip(3)
    page.wait_for_function("star().burst")
    expect(page.locator("#hint")).to_have_text("Build passed · Glint")

    # A train that takes ten minutes to reach. The reminder survives a reload and follows a delay.
    page.evaluate("""stop => { localStorage['glint-station'] = JSON.stringify(stop); delete localStorage['glint-going']; }""",
                  dict(id="NSR:StopPlace:59872", name="Oslo S", lat=59.91, lon=10.75))
    page.reload()
    expect(status).to_have_text("Classic", timeout=60000)
    press('#pages [aria-label="Today"]')
    page.wait_for_timeout(1200)
    page.keyboard.press("ArrowUp")
    level(page, 0, "today")
    train = page.locator("[aria-label=Trains] .call")
    expect(page.locator("#hint")).to_have_text("Tap the stop for your lines · A departure for when to leave")
    press("[aria-label=Trains] .call")
    page.locator("#go input").fill("20")
    page.wait_for_timeout(200)
    page.screenshot(path=f"screens/{name}-reminder.png")
    press("#go [value=remind]")
    expect(train).to_have_attribute("aria-pressed", "true")
    expect(page.locator("#hint")).to_contain_text("Glint tells you to leave at")
    # It stays when the list has loaded again, which happens right after.
    page.wait_for_timeout(1500)
    expect(page.locator("#hint")).to_contain_text("Glint tells you to leave at")
    page.screenshot(path=f"screens/{name}-reminder-set.png")
    page.reload()
    expect(status).to_have_text("Classic", timeout=60000)
    # It leaves in 95 minutes, so 71 minutes later there are four left to get ready.
    skip(71)
    expect(notice).to_contain_text("Leave in 5 min")
    expect(notice).to_contain_text("L2 to Ski")
    page.wait_for_timeout(300)
    page.screenshot(path=f"screens/{name}-alert-soon.png")
    travel.late = 60
    skip(1.2)
    expect(notice).to_be_hidden()
    travel.late = 0
    skip(4)
    expect(notice).to_contain_text("Leave now")
    press("#bell")
    expect(notice).to_be_hidden()
    press("#bell")
    page.evaluate("delete localStorage['glint-going']")

    # A reminder survives a reload, waits until you tap it, and can come back ten minutes later.
    page.evaluate("""() => { const at = performance.timeOrigin + performance.now() + 5 * 60000;
        localStorage['glint-reminders'] = JSON.stringify([{ id: 'a', text: 'Ringe mamma', at }, { id: 'b', text: 'Vanne', at: at + 864e5, repeat: 'daily' }, { id: 'c', text: 'Steke brød', at: at + 20 * 60000 }]); }""")
    page.reload()
    expect(status).to_have_text("Classic", timeout=60000)
    rested()
    expect(notice).to_be_hidden()
    skip(5)
    expect(notice).to_have_text("ReminderRinge mamma")
    expect(status).to_have_text("Surprised")
    page.wait_for_timeout(1500)
    page.screenshot(path=f"screens/{name}-alert-reminder.png")
    skip(2)
    expect(notice).to_have_text(re.compile(r"^(\w+ )?\d\d:\d\dRinge mamma$"))
    press("#notice button")
    expect(notice).to_be_hidden()
    level(page, 0, "notes")
    page.wait_for_timeout(900)
    page.screenshot(path=f"screens/{name}-reminder-due.png")
    press("#notes .later")
    expect(page.locator("#notes .due")).to_have_count(0)
    skip(10.1)
    expect(notice).to_have_text("ReminderRinge mamma")
    press("#notes .due .tick")
    expect(notice).to_be_hidden()
    expect(page.locator("#notes .tick")).to_have_count(2, timeout=5000)
    # A swipe up puts an alert away without opening anything, and the reminder stays in the list.
    skip(10)
    expect(notice).to_contain_text("Steke brød")
    page.wait_for_timeout(1500)
    press('#pages [aria-label="Clock"]')
    page.wait_for_timeout(900)
    box = notice.bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    if name == "desktop":
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x, y - 30, steps=5)
        page.mouse.up()
    else:
        client = page.context.new_cdp_session(page)
        for kind, up in (("touchStart", 0), ("touchMove", 10), ("touchMove", 20), ("touchMove", 30), ("touchEnd", None)):
            client.send("Input.dispatchTouchEvent", dict(type=kind, touchPoints=[] if up is None else [dict(x=x, y=max(1, y - up))]))
            page.wait_for_timeout(16)
        client.detach()
    expect(notice).to_be_hidden()
    expect(page.locator('#pages [aria-label="Clock"]')).to_have_attribute("aria-current", "true")
    expect(page.locator("#notes .due")).to_have_count(1)
    level(page, 1, "clock")
    page.evaluate("delete localStorage['glint-reminders']")

    # A paused timer survives a reload. One that ran out while Glint was closed is told when it opens.
    page.evaluate("localStorage['glint-timer'] = JSON.stringify({ left: 90000, length: 300000 })")
    page.reload()
    expect(status).to_have_text("Classic", timeout=60000)
    expect(page.locator("#timer .drop span")).to_have_text("1:30")
    expect(page.locator("#timer p")).to_have_text("Paused")
    page.evaluate("localStorage['glint-timer'] = JSON.stringify({ end: Date.now() - 20 * 60000, length: 300000 })")
    page.reload()
    expect(page.locator("#hint")).to_have_text(re.compile(r"^Your timer ended at (\w+ )?\d\d:\d\d$"), timeout=60000)
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-timer-missed.png")
    expect(page.locator("#timer .drop span")).to_have_text("5:00")
    assert page.evaluate("localStorage['glint-timer']") is None

    # A Focus ends in a break, and the break gives your own time back.
    page.evaluate("() => { localStorage['glint-timer'] = JSON.stringify({ end: Date.now() - 60000, length: 1500000 }); localStorage['glint-focus'] = JSON.stringify({ before: 420000, rest: 5 }); }")
    page.reload()
    expect(page.locator("#hint")).to_have_text(re.compile(r"^Well done! Your break lasts until \d\d:\d\d$"), timeout=60000)
    expect(page.locator("#timer .drop span")).to_have_text(re.compile("^3:"))
    skip(4)
    expect(page.locator("#hint")).to_have_text("Your break is over · Ready when you are")
    expect(page.locator("#timer .drop span")).to_have_text("7:00")
    page.evaluate("delete localStorage['glint-focus-rounds']")

    # A meeting wakes Glint, also at night.
    gemini.meeting = datetime.now(timezone.utc) + timedelta(minutes=14)
    page.reload()
    expect(status).to_have_text("Classic", timeout=60000)
    press("#dim")
    expect(page.locator("#night")).to_be_visible()
    rested()
    expect(notice).to_be_hidden()
    skip(5)
    expect(notice).to_have_text(re.compile("^In [89] minDesignmøte$"))
    expect(status).to_have_text("Surprised")
    expect(page.locator("#night")).to_be_hidden()
    page.wait_for_timeout(1200)
    page.screenshot(path=f"screens/{name}-alert-meeting.png")
    press("#window")
    page.wait_for_timeout(500)
    page.screenshot(path=f"screens/{name}-alert-bare.png")
    press("#exit")
    press("#notice button")
    level(page, 3, "clock")
    expect(notice).to_be_hidden()


def closed(page, name, press, gemini):
    """Glint can be installed as an app, and it tells you things when it is closed."""
    devtools = page.context.new_cdp_session(page)
    manifest = devtools.send("Page.getAppManifest")
    assert manifest["url"].endswith("/glint/manifest.webmanifest") and not manifest["errors"], manifest
    # These windows are private, where nothing can be installed. That must be the only thing in the way.
    problems = [each["errorId"] for each in devtools.send("Page.getInstallabilityErrors")["installabilityErrors"]]
    assert set(problems) <= {"in-incognito"}, problems
    page.context.grant_permissions(["notifications", "microphone"])
    # Stands in for the browser's push service, which checks can't reach.
    page.add_init_script("""{ let current = null;
        PushManager.prototype.getSubscription = async () => current;
        PushManager.prototype.subscribe = async ({ applicationServerKey }) => current = { endpoint: 'https://push.test/1', options: { applicationServerKey },
            toJSON: () => ({ endpoint: 'https://push.test/1', keys: {} }), unsubscribe: async () => { current = null; return true; } }; }""")
    page.reload()
    expect(page.locator("#status")).to_have_text("Classic", timeout=60000)
    dialog = page.locator("#push")
    press("#bell")
    press("#bell")
    expect(dialog).to_be_visible()
    expect(dialog.locator("[name=passcode]")).to_be_hidden()
    assert dialog.evaluate("each => each.getBoundingClientRect().top >= 0 && each.getBoundingClientRect().bottom <= innerHeight")
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-notifications.png")
    press("#push [value=cancel]")
    expect(dialog).to_be_hidden()
    assert not gemini.devices
    press("#bell")
    press("#bell")
    press("#push [name=build]")
    press("#push [value=allow]")
    expect(page.locator("#hint")).to_have_text("Glint now tells you things here when it is closed")
    assert gemini.kinds == ["reminder", "timer", "meeting", "leave", "agent"] and gemini.going is None, (gemini.kinds, gemini.going)
    assert gemini.devices == ["https://push.test/1"]
    # The bell takes it along, and lets you choose again.
    press("#bell")
    page.wait_for_timeout(500)
    assert not gemini.devices
    press("#bell")
    page.wait_for_timeout(500)
    assert gemini.devices
    expect(dialog.locator("[value=allow]")).to_have_text("Save")
    expect(dialog.locator("[name=build]")).not_to_be_checked()
    press("#push [value=cancel]")

    found = []
    devtools.on("ServiceWorker.workerRegistrationUpdated", lambda event: found.extend(event["registrations"]))
    devtools.send("ServiceWorker.enable")
    page.wait_for_timeout(300)
    worker, home = page.context.service_workers[0], urlparse(base)
    def deliver(kind, title):
        devtools.send("ServiceWorker.deliverPushMessage", dict(origin=f"{home.scheme}://{home.netloc}", registrationId=found[0]["registrationId"],
                      data=json.dumps(dict(id="a", kind=kind, title=title, body="Text", at=round(time.time() * 1000)))))
        page.wait_for_timeout(700)
        return worker.evaluate("async () => (await registration.getNotifications()).map(({ title, body }) => [title, body])")
    # While you look at Glint, it tells you itself.
    assert deliver("reminder", "Ringe mamma") == []
    page.goto("about:blank")
    assert deliver("reminder", "Ringe mamma") == [["Ringe mamma", "Text"]]
    # A tap on one opens what it is about.
    page.goto(base + "?about=reminder")
    expect(page.locator("#status")).to_have_text("Classic", timeout=60000)
    page.wait_for_timeout(300)
    assert worker.evaluate("async () => (await registration.getNotifications()).length") == 0
    assert "about" not in page.url
    level(page, 0, "notes")
    worker.evaluate("async () => { for (const each of await clients.matchAll({ type: 'window' })) each.postMessage({ about: 'meeting' }); }")
    level(page, 3, "clock")
    # The server gets to know which departure you want to catch.
    page.evaluate("""() => { localStorage['glint-going'] = JSON.stringify({ id: 'test 1', at: Date.now() + 36e5, walk: 5, line: 'L2', to: 'Ski', stop: { id: 'NSR:StopPlace:1' } }); }""")
    page.reload()
    expect(page.locator("#status")).to_have_text("Classic", timeout=60000)
    page.wait_for_timeout(1500)
    assert gemini.going and gemini.going["id"] == "test 1", gemini.going
    # It hears about a timer right away, and when that is paused.
    page.evaluate("document.querySelector('#timer .drop').click()")
    page.wait_for_timeout(7000)
    assert gemini.timer and gemini.timer["use"] == "timer" and 280000 < gemini.timer["end"] - time.time() * 1000 < 300000, gemini.timer
    page.evaluate("document.querySelector('#timer .drop').click()")
    page.wait_for_timeout(7000)
    assert gemini.timer is None, gemini.timer
    page.evaluate("document.querySelector('#timer button').click()")
    page.evaluate("delete localStorage['glint-going']")
    page.reload()
    expect(page.locator("#status")).to_have_text("Classic", timeout=60000)


def beside_the_desk(page):
    """Glint opens in Desk view. Most checks begin outside it, as after leaving it in the same tab."""
    page.add_init_script("try { sessionStorage['glint-desk'] ??= 'off'; } catch {}")
    return page


def on_the_desk(page, name, press):
    """The face stays awake above a big clock, and what comes next shows below it."""
    desk, words = page.locator("#desk"), page.locator("#desk button")
    page.evaluate("localStorage['glint-todo'] = JSON.stringify([{ id: 'a', text: 'Kjøpe melk og brød' }])")
    page.reload()
    expect(page.locator("#status")).to_have_text("Classic", timeout=60000)
    # It stands at the top beside the other two ways to see only the face, and everything there fits.
    top = [page.locator(f"header {part}").bounding_box() for part in ("h1", "#stand", "#window", "#full")]
    assert all(a["x"] + a["width"] <= b["x"] for a, b in zip(top, top[1:])) and top[-1]["x"] + top[-1]["width"] <= page.viewport_size["width"], top
    press("#stand")
    expect(desk).to_be_visible()
    expect(desk).to_have_attribute("aria-label", re.compile(r"^\d\d:\d\d"))
    expect(words).to_contain_text("Kjøpe melk og brød", timeout=10000)
    page.wait_for_timeout(1200)
    page.screenshot(path=f"screens/{name}-desk.png")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight + 1")
    box, width = desk.bounding_box(), page.viewport_size["width"]
    assert box["x"] >= -10 and box["x"] + box["width"] <= width + 10, box
    digits, line = page.locator("#desk svg").bounding_box(), words.bounding_box()
    assert digits["width"] >= 190 and digits["y"] >= page.viewport_size["height"] / 2 and line["y"] + line["height"] <= page.viewport_size["height"], (digits, line)
    # A tap opens the list it is from, and the clock is back with the face.
    press("#desk button")
    expect(desk).to_be_hidden()
    expect(page.locator("#today")).to_contain_text("Kjøpe melk og brød")
    page.keyboard.press("ArrowLeft")
    page.keyboard.press("ArrowLeft")
    expect(desk).to_be_visible()
    page.wait_for_timeout(900)
    # It comes back by itself after a reload, and you leave it like the face view.
    page.reload()
    expect(desk).to_be_visible(timeout=60000)
    page.locator("#touch").hover()
    press("#exit")
    expect(desk).to_be_hidden()
    expect(page.locator("header")).to_be_visible()
    assert page.evaluate("sessionStorage['glint-desk'] === 'off'")
    page.evaluate("delete localStorage['glint-todo']")
    page.reload()
    expect(page.locator("#status")).to_have_text("Classic", timeout=60000)
    expect(page.locator("header")).to_be_visible()
    # A fresh page opens in it, but not when a notification brought you there.
    fresh = page.context.browser.new_page(viewport=page.viewport_size)
    fresh.goto(base)
    expect(fresh.locator("#desk")).to_be_visible(timeout=60000)
    expect(fresh.locator("header")).to_be_hidden()
    fresh.close()
    fresh = page.context.browser.new_page(viewport=page.viewport_size)
    fresh.goto(base + "?about=reminder")
    expect(fresh.locator("#status")).to_have_text("Classic", timeout=60000)
    expect(fresh.locator("header")).to_be_visible()
    fresh.close()


def talking_at_the_desk(page, name, press, gemini):
    """Everything you need for a conversation is in Desk view: the button, what Glint says and what goes wrong."""
    kept = page.evaluate("[localStorage['glint-passcode'] ?? null, localStorage['glint-subtitles'] ?? null]")
    page.evaluate("localStorage['glint-passcode'] = 'sparkle'; localStorage['glint-subtitles'] = 'on'")
    page.reload()
    expect(page.locator("#status")).to_have_text("Classic", timeout=60000)
    page.evaluate("() => { window.ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); }")
    desk, talk, hint, status = (page.locator(part) for part in ("#desk", "#talk", "#hint", "#status"))
    gemini.mute, gemini.failed, gemini.loud = False, False, 0
    press("#stand")
    expect(desk).to_be_visible()
    # What goes wrong is said, also here.
    page.evaluate("() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('', 'NotAllowedError')); }")
    press("#talk")
    expect(hint).to_contain_text("Microphone blocked")
    expect(hint).to_be_visible()
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-desk-problem.png")
    digits, told = page.locator("#desk svg").bounding_box(), hint.bounding_box()
    assert told["y"] >= digits["y"] + digits["height"] and told["y"] + told["height"] <= page.viewport_size["height"], (digits, told)
    page.evaluate("() => { navigator.mediaDevices.getUserMedia = ask; }")
    press("#talk")
    expect(talk).to_have_text("End talk")
    expect(page.locator("#words p").last).to_have_text("Hei! Jeg er Glint.", timeout=15000)
    expect(page.locator("#words p").last).to_be_visible()
    expect(desk).to_be_visible()
    page.wait_for_timeout(700)
    page.screenshot(path=f"screens/{name}-desk-talk.png")
    digits, said = page.locator("#desk svg").bounding_box(), page.locator("#words").bounding_box()
    assert said["y"] >= digits["y"] + digits["height"] - 2 and said["y"] + said["height"] <= page.viewport_size["height"], (digits, said)
    corner, leave = page.locator("footer > .actions").bounding_box(), page.locator("#exit")
    page.locator("#touch").hover()
    assert not leave.is_visible() or corner["x"] + corner["width"] <= leave.bounding_box()["x"] or corner["y"] + corner["height"] <= leave.bounding_box()["y"], (corner, leave.bounding_box())
    # You can also end it from another page.
    page.keyboard.press("ArrowRight")
    expect(desk).to_be_hidden()
    press("#talk")
    expect(talk).to_be_hidden()
    page.keyboard.press("ArrowLeft")
    expect(talk).to_have_text("Talk")
    expect(talk).to_be_visible()
    expect(status).to_have_text("Classic")
    page.keyboard.press("Escape")
    expect(desk).to_be_hidden()
    page.evaluate("""([passcode, subtitles]) => { for (const [key, value] of Object.entries({ 'glint-passcode': passcode, 'glint-subtitles': subtitles }))
        value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); }""", kept)
    page.reload()
    expect(status).to_have_text("Classic", timeout=60000)


def without_connection(browser):
    """Glint keeps a whole copy of itself, and opens it when the site doesn't answer."""
    page = beside_the_desk(browser.new_page())
    page.goto(base)
    expect(page.locator("#status")).to_have_text("Classic", timeout=60000)
    for _ in range(80):
        if page.evaluate("async () => { for (const name of await caches.keys()) if (await (await caches.open(name)).match('./kept')) return true; return false; }"):
            break
        page.wait_for_timeout(500)
    else:
        raise AssertionError("No copy was kept")
    page.context.set_offline(True)
    page.reload()
    expect(page.locator("#status")).to_have_text("Classic", timeout=60000)
    expect(page.locator("#hint")).to_contain_text("No connection")
    page.screenshot(path="screens/offline.png")
    page.locator('#pages [aria-label="Chess"]').click()
    page.locator("#chess").screenshot()
    page.context.set_offline(False)
    page.close()


def stale(browser):
    """Right after an update, a browser may mix old and new files. Glint then fetches them again by itself."""
    for file, answer in (("push.js", dict(status=404)), ("push.js", dict(content_type="text/javascript", body="export const Old = 1;")),
                         ("_framework/dotnet.js", dict(content_type="text/javascript", body="export const dotnet = { create: async () => { throw new Error('Old'); } };"))):
        page, broken = browser.new_page(), [True]
        page.route("**/" + file, lambda route: route.fulfill(**answer) if broken[0] else route.fallback())
        page.goto(base, wait_until="commit")
        page.wait_for_function("sessionStorage['glint-again']", timeout=60000)
        broken[0] = False
        expect(page.locator("#status")).to_have_text("Classic", timeout=60000)
        page.close()
    # When that doesn't help either, it says so instead of waiting forever.
    page = browser.new_page()
    page.route("**/push.js", lambda route: route.fulfill(status=404))
    page.goto(base, wait_until="commit")
    expect(page.locator("#loading")).to_contain_text("Glint couldn’t start.", timeout=60000)
    page.unroute("**/push.js")
    page.locator("#retry").click()
    expect(page.locator("#status")).to_have_text("Classic", timeout=60000)
    page.close()


def two_devices(page, name, press, gemini):
    """What you do here shows up on another device with the passcode, and the other way around."""
    here, there = page, beside_the_desk(page.context.browser.new_page(viewport=dict(width=820, height=1000)))
    problems = []
    there.on("pageerror", lambda error: problems.append(str(error)))
    gemini.serve(there)
    soon = 45000  # A device asks every half minute.
    try:
        here.bring_to_front()
        here.evaluate("""() => { localStorage['glint-todo'] = JSON.stringify(['Milk', 'Bread']); localStorage['glint-notes'] = '[]'; localStorage['glint-reminders'] = '[]';
            localStorage['glint-chess-record'] = '{"1":[2,1,0]}'; localStorage['glint-chess'] = JSON.stringify({ level: 1, side: 1, played: ['e2e4', 'e7e5'] });
            for (const key of ['glint-passcode', 'glint-chess-others', 'glint-going']) delete localStorage[key]; }""")
        # It may be sharing right now. Without the passcode it doesn't start again, and what it brings is forgotten too.
        here.wait_for_timeout(1500)
        gemini.shared.clear()
        here.evaluate("() => { delete localStorage['glint-shared']; localStorage['glint-passcode'] = 'sparkle'; }")
        here.reload()
        expect(here.locator("#status")).to_have_text("Classic", timeout=60000)
        expect(here.locator("#overview .todos button span")).to_have_text(["Milk", "Bread"])
        there.goto(base)
        there.evaluate("""() => { localStorage['glint-passcode'] = 'sparkle'; localStorage['glint-todo'] = JSON.stringify(['Milk', 'Lamp']);
            localStorage['glint-notes'] = JSON.stringify([{ id: 'n', text: 'The key is under the mat' }]); localStorage['glint-chess-record'] = '{"1":[1,0,0]}'; }""")
        there.reload()
        expect(there.locator("#status")).to_have_text("Classic", timeout=60000)
        # Both lists are kept, without the double, and the game goes on where it was.
        expect(there.locator("#overview .todos button span")).to_have_text(["Milk", "Bread", "Lamp"])
        expect(there.locator("#chess [aria-label^=e4]")).to_have_attribute("aria-label", "e4, white pawn")
        there.locator("#pages button").nth(9).click()
        there.wait_for_timeout(900)
        there.locator("#chess .new").click()
        expect(there.locator("#new-game .record")).to_have_text("You have won 3 and lost 1")
        there.locator("#new-game [value=cancel]").click()
        there.locator("#chess [aria-label^=g1]").click()
        there.locator("#chess [aria-label^=f3]").click()
        expect(there.locator("#chess p")).to_have_text(re.compile("^Glint: "), timeout=15000)
        there.locator("#pages button").nth(2).click()
        there.wait_for_timeout(900)
        there.locator("#overview .todos button").first.click()
        expect(here.locator("#notes .slip")).to_have_text(["The key is under the mat"], timeout=soon)
        expect(here.locator("#chess [aria-label^=f3]")).to_have_attribute("aria-label", "f3, white knight", timeout=soon)
        expect(here.locator("#overview .todos button span")).to_have_text(["Bread", "Lamp"], timeout=soon)
        assert here.evaluate("JSON.parse(localStorage['glint-chess']).played.length") == 4
        there.locator("#pages button").nth(3).click()
        there.wait_for_timeout(900)
        there.screenshot(path=f"screens/{name}-second-device.png")
        assert not problems, problems
    finally:
        there.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel=os.getenv("GLINT_CHROME", "chrome"), args=[
        "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
        f"--use-file-for-fake-audio-capture={voice}"])
    for name, width, height in [("desktop", 1280, 800), ("phone", 390, 844), ("landscape", 844, 390)]:
        if name not in os.getenv("GLINT_LAYOUTS", "desktop phone landscape").split():
            continue
        page = browser.new_page(viewport=dict(width=width, height=height),
                                has_touch=name != "desktop", is_mobile=name != "desktop")
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda msg: print(msg.type, msg.text[:500]) if msg.type in ("error", "warning") else None)
        page.on("response", lambda response: errors.append(str(response.status) + " " + response.url)
                if response.status >= 400 and not re.search(r"voice\.test|\.spotify\.com|//lichess\.org/api/games/user/nobody\?", response.url) else None)
        gemini = FakeGemini(page)
        # Where the star is, and whether it is in pieces.
        page.add_init_script("""window.star = () => { const [main, ...pieces] = document.querySelectorAll('#companion svg'), box = main.getBoundingClientRect();
            return { x: box.x + box.width / 2, y: box.y + box.height / 2, shape: main.firstChild.getAttribute('d'),
                burst: pieces.some(piece => piece.style.display !== 'none') }; }""")
        # The taps that Chrome sent no click for, and Glint caught.
        page.add_init_script("window.caught = []; addEventListener('click', e => e.isTrusted || caught.push(e.target.textContent.trim() || e.target.id), true)")
        beside_the_desk(page)
        page.goto(base)
        status = page.locator("#status")
        def press(selector):
            button = page.locator(selector)
            if name == "desktop":
                button.click()
            else:
                button.tap()
        try:
            page.wait_for_selector("#status:text-is('Classic'), #retry:visible", timeout=60000)
            assert not page.locator("#retry").is_visible(), "Glint failed to start"
            expect(page.locator("#visor canvas").first).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert page.evaluate("""document.fonts.ready.then(() => ['500 16px Barlow', '700 16px "Barlow Condensed"'].every(font =>
                document.fonts.check(font)) && document.fonts.size === 8 && ![...document.fonts].some(font => font.status === 'error'))""")
            assert page.evaluate("document.documentElement.scrollHeight <= innerHeight + 1")
            # The star stands on the first dot, and opens the menu.
            follow(page)
            expect(page.locator("#menu")).to_be_hidden()
            press("#pages [aria-current=true]")
            page.wait_for_timeout(900)
            page.screenshot(path=f"screens/{name}-menu.png")
            box, stage = page.locator("#menu").bounding_box(), page.locator("#stage").bounding_box()
            assert box["x"] >= 0 and box["x"] + box["width"] <= width and box["y"] > stage["y"], (box, stage)
            if name != "desktop":
                lost_tap(page, press)
            press("#motion")
            expect(page.locator("#chase")).to_be_disabled()
            page.wait_for_timeout(350)
            page.screenshot(path=f"screens/{name}.png")
            poses = set()
            for mood in ("Classic", "Listening", "Thinking", "Speaking", "Happy", "Sleeping", "Surprised", "Loving", "Sad", "Curious"):
                press(f'[data-mood="{mood}"]')
                expect(status).to_have_text(mood)
                page.wait_for_timeout(180)
                poses.add(page.locator("#stage").screenshot())
            assert len(poses) == 10, "Expected ten distinct rendered expressions"
            # A chosen feeling stays, and a tap ends it.
            page.wait_for_timeout(3500)
            expect(status).to_have_text("Curious")
            press('[data-mood="Sleeping"]')
            press("#touch")
            expect(status).to_have_text("Surprised")
            press("#pages [aria-current=true]") if page.locator("#menu").is_hidden() else None
            press("#motion")
            press("#demo")
            expect(status).to_have_text("Listening")
            expect(page.locator("#menu")).to_be_hidden()
            press("#pages [aria-current=true]")
            press("#chase")
            expect(status).to_have_text("Classic")
            # The star flies across the face and comes back.
            page.wait_for_function("star().y < document.querySelector('#pages').getBoundingClientRect().top - 60")
            page.wait_for_timeout(1200)
            page.screenshot(path=f"screens/{name}-chase.png")
            follow(page)
            press("#pages [aria-current=true]")
            press("#mic")
            expect(page.locator("#mic")).to_have_text("Mic on")
            expect(status).to_have_text("Listening", timeout=10000)
            page.wait_for_timeout(500)
            page.screenshot(path=f"screens/{name}-voice.png")
            expect(status).to_have_text("Classic", timeout=10000)
            expect(status).to_have_text("Listening", timeout=10000)
            press("#mic")
            expect(page.locator("#mic")).to_have_text("Mic off")
            expect(status).to_have_text("Classic")
            talk = page.locator("#talk")
            press("#talk")
            expect(page.locator("#ask")).to_be_visible()
            page.screenshot(path=f"screens/{name}-passcode.png")
            page.locator("#passcode").fill("wrong")
            press("#ask .primary")
            expect(page.locator("#hint")).to_contain_text("passcode didn’t work")
            press("#talk")
            page.locator("#passcode").fill("sparkle")
            press("#ask .primary")
            expect(talk).to_have_text("End talk")
            expect(page.locator("#demo")).to_be_disabled()
            assert gemini.setup == dict(model="models/gemini-4-live"), gemini.setup
            page.evaluate("""() => { window.moods = []; const status = document.getElementById('status');
                new MutationObserver(() => moods.push(status.textContent)).observe(status, { childList: true }); }""")
            page.wait_for_function("window.moods.at(-1) === 'Speaking'", timeout=10000)
            assert page.evaluate("moods.slice(-3).join()") == "Listening,Thinking,Speaking", page.evaluate("moods")
            page.wait_for_timeout(350)
            page.screenshot(path=f"screens/{name}-talk.png")
            expect(page.locator("#words p").last).to_have_text("Hei! Jeg er Glint.")
            page.screenshot(path=f"screens/{name}-subtitles.png")
            assert gemini.answers == [dict(id="call-1", name="show_feeling", response=dict(output="ok"), scheduling="SILENT")], gemini.answers
            assert page.evaluate("document.documentElement.scrollHeight <= innerHeight + 1")
            # Cutting in stops the reply at once.
            gemini.send(serverContent=dict(interrupted=True))
            expect(status).not_to_have_text("Speaking", timeout=400)
            # Google closes connections regularly. The conversation carries on with its memory.
            gemini.send(goAway=dict(timeLeft="5s"))
            expect(status).to_have_text("Speaking", timeout=10000)
            assert gemini.connections == 2 and gemini.asked[-1]["handle"] == "handle-1", gemini.asked
            press("#talk")
            expect(talk).to_have_text("Talk")
            expect(status).to_have_text("Classic")
            expect(page.locator("#demo")).to_be_enabled()
            heard = gemini.heard
            page.wait_for_timeout(300)
            assert gemini.heard == heard, "Audio was sent after the conversation ended"
            # The saved passcode starts the next one directly. At the free limit another model takes over. At the limit of both, it takes a break.
            press("#talk")
            expect(talk).to_have_text("End talk")
            gemini.send(serverContent=dict(outputTranscription=dict(text="Hei igjen!"), turnComplete=True))
            page.wait_for_timeout(300)
            gemini.socket.close(code=1011, reason="You exceeded your current quota")
            expect(page.locator("#hint")).to_contain_text("I’m back")
            assert gemini.setup == dict(model="models/gemini-live-1") and gemini.asked[-1]["careful"], gemini.asked[-1]
            assert "handle" not in gemini.asked[-1] and dict(who="glint", text="Hei igjen!") in gemini.asked[-1]["recent"], gemini.asked[-1]
            gemini.socket.close(code=1011, reason="You exceeded your current quota")
            expect(page.locator("#hint")).to_contain_text("Catching my breath")
            expect(talk).to_have_text("End talk")
            page.screenshot(path=f"screens/{name}-break.png")
            if name == "desktop":
                expect(page.locator("#hint")).to_contain_text("I’m back", timeout=25000)
                assert gemini.setup == dict(model="models/gemini-4-live") and gemini.asked[-1]["recent"], gemini.asked[-1]
            press("#talk")
            expect(talk).to_have_text("Talk")
            page.evaluate("""() => { navigator.mediaDevices.getUserMedia =
                () => Promise.reject(new DOMException('', 'NotAllowedError')); }""")
            press("#pages [aria-current=true]")
            press("#mic")
            expect(page.locator("#hint")).to_contain_text("Microphone blocked")
            page.keyboard.press("Escape")
            expect(page.locator("#menu")).to_be_hidden()
            expect(page.locator("#mic")).to_be_enabled()
            widgets(page, name, press, gemini)
            # Face only in the window leaves the browser alone. The other one fills the screen.
            press("#window")
            expect(page.locator("#status")).to_be_hidden()
            assert not page.evaluate("Boolean(document.fullscreenElement)")
            assert page.locator("#stage").bounding_box() == dict(x=0, y=0, width=width, height=height)
            page.wait_for_timeout(300)
            page.screenshot(path=f"screens/{name}-face-only.png")
            press("#exit")
            press("#full")
            page.wait_for_function("document.fullscreenElement")
            expect(page.locator("#status")).to_be_hidden()
            press("#exit")
            expect(page.locator("#status")).to_be_visible()
            spotify(page, name, press, gemini)
            # Logging in to Lichess and coming back starts Glint again, so this is after everything that has to go on without a break.
            person(page, name, press, name != "desktop")
            by_voice(page, name, press, gemini)
            by_search(page, name, press, gemini)
            ordering(page, name, press, gemini)
            settling(page, name, press, gemini)
            petting(page, name)
            by_name(page, name, press, gemini)
            unheard(page, name, press)
            echoing(page, name, press, gemini)
            by_camera(page, name, press, gemini)
            in_writing(page, name, press, gemini)
            coding(page, name, press, gemini)
            closed(page, name, press, gemini)
            by_itself(page, name, press, gemini)
            on_the_desk(page, name, press)
            talking_at_the_desk(page, name, press, gemini)
            if name == "desktop":
                scrolling(page)
                two_devices(page, name, press, gemini)
                stale(browser)
                without_connection(browser)
            assert not errors, errors
            print(name, "passed")
        finally:
            print(name, "taps without a click:", page.evaluate("caught"))
            page.screenshot(path=f"screens/{name}-end.png")
            page.close()
    browser.close()
