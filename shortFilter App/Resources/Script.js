// Talks to ViewController: "open-youtube", "buy", "restore", "feedback", "review", "share", "guide-done". ViewController calls window.sfApp.*.
function send(action, fallback) {
    try { webkit.messageHandlers.controller.postMessage(action); }
    catch (e) { if (fallback) fallback(); }
}
document.getElementById("open-youtube").addEventListener("click", () =>
    send("open-youtube", () => { location.href = "https://m.youtube.com/"; }));
document.getElementById("buy").addEventListener("click", () => send("buy"));
document.getElementById("restore").addEventListener("click", () => send("restore"));
for (const id of ["feedback", "review", "share"]) {
    document.getElementById(id).addEventListener("click", () =>
        send(id, id === "feedback" ? () => { location.href = "mailto:kumatech@icloud.com"; } : null));
}

const $ = id => document.getElementById(id);
let noticeTimer = 0;

// ---- Setup guide: swipeable welcome slides ----
const guide = {
    el: $("guide"), track: $("guide-track"), dots: [...document.querySelectorAll("#guide-dots b")],
    get count() { return this.dots.length; },
    get index() { return Math.round(this.track.scrollLeft / Math.max(1, this.track.clientWidth)); },
    open(fromStart) {
        this.el.hidden = false;
        document.body.classList.add("guide-open");
        if (fromStart !== false) this.track.scrollLeft = 0;
        this.update();
    },
    close() {
        this.el.hidden = true;
        document.body.classList.remove("guide-open");
        send("guide-done");
    },
    go(i) { this.track.scrollTo({ left: i * this.track.clientWidth, behavior: "smooth" }); },
    update() {
        const i = this.index, last = i >= this.count - 1;
        this.dots.forEach((d, n) => d.classList.toggle("on", n === i));
        $("guide-next").textContent = i === 0 ? "Get Started" : last ? "Open YouTube in Safari" : "Next";
        $("guide-done").classList.toggle("ghost", !last);
        $("guide-skip").hidden = last;
    }
};
guide.track.addEventListener("scroll", () => guide.update(), { passive: true });
window.addEventListener("resize", () => guide.update());
$("show-guide").addEventListener("click", () => guide.open());
$("guide-skip").addEventListener("click", () => guide.close());
$("guide-done").addEventListener("click", () => guide.close());
$("guide-next").addEventListener("click", () => {
    if (guide.index < guide.count - 1) return guide.go(guide.index + 1);
    guide.close();
    send("open-youtube", () => { location.href = "https://m.youtube.com/"; });
});
document.addEventListener("keydown", e => {
    if (guide.el.hidden) return;
    if (e.key === "ArrowRight") guide.go(Math.min(guide.count - 1, guide.index + 1));
    if (e.key === "ArrowLeft") guide.go(Math.max(0, guide.index - 1));
    if (e.key === "Escape") guide.close();
});
window.sfApp = {
    // {unlocked, busy, trialDays, daysLeft, price}
    setLicense(s) {
        $("plan").hidden = false;
        $("plan").classList.toggle("owned", !!s.unlocked);
        $("plan").classList.toggle("ended", !s.unlocked && s.daysLeft <= 0);
        if (s.unlocked) {
            $("plan-badge").textContent = "Unlocked";
            $("plan-title").textContent = "Thank you for your support";
            $("plan-msg").textContent = "TubeSieve is yours for good, on every device with this Apple ID.";
        } else if (s.daysLeft > 0) {
            $("plan-badge").textContent = "Free trial";
            $("plan-title").textContent = s.daysLeft + (s.daysLeft === 1 ? " day left" : " days left");
            $("plan-msg").textContent = "Everything works during your " + s.trialDays + "-day trial. Unlock it for good with one purchase. No subscription.";
        } else {
            $("plan-badge").textContent = "Trial ended";
            $("plan-title").textContent = "Filtering is paused";
            $("plan-msg").textContent = "Unlock TubeSieve with a one-time purchase to keep YouTube filtered. No subscription.";
        }
        $("buy").hidden = !!s.unlocked;
        $("restore").hidden = !!s.unlocked;
        $("buy").disabled = $("restore").disabled = !!s.busy;
        $("buy").textContent = s.busy ? "Please wait…" : ("Unlock forever" + (s.price ? " · " + s.price : ""));
    },
    // Home Screen quick actions: "setup" or "help".
    scrollTo(id) {
        if (id === "setup") return guide.open();
        if (!guide.el.hidden) guide.close();
        const el = $(id);
        if (!el) return;
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        if (id === "help") {
            const first = el.nextElementSibling && el.nextElementSibling.querySelector("details");
            if (first) { first.classList.remove("flash"); void first.offsetWidth; first.classList.add("flash"); }
        }
    },
    // First launch: show the welcome slides.
    showGuide() { guide.open(); },
    notice(text) {
        const n = $("notice");
        n.textContent = text; n.hidden = false;
        clearTimeout(noticeTimer);
        noticeTimer = setTimeout(() => { n.hidden = true; }, 6000);
    }
};
