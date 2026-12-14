// Talks to ViewController: "open-youtube", "buy", "restore". ViewController calls window.sfApp.*.
function send(action, fallback) {
    try { webkit.messageHandlers.controller.postMessage(action); }
    catch (e) { if (fallback) fallback(); }
}
document.getElementById("open-youtube").addEventListener("click", () =>
    send("open-youtube", () => { location.href = "https://m.youtube.com/"; }));
document.getElementById("buy").addEventListener("click", () => send("buy"));
document.getElementById("restore").addEventListener("click", () => send("restore"));

const $ = id => document.getElementById(id);
let noticeTimer = 0;
window.sfApp = {
    // {unlocked, busy, trialDays, daysLeft, price}
    setLicense(s) {
        $("plan").hidden = false;
        $("plan").classList.toggle("owned", !!s.unlocked);
        $("plan").classList.toggle("ended", !s.unlocked && s.daysLeft <= 0);
        if (s.unlocked) {
            $("plan-badge").textContent = "Unlocked";
            $("plan-title").textContent = "Thank you for your support";
            $("plan-msg").textContent = "shortFilter is yours for good, on every device with this Apple ID.";
        } else if (s.daysLeft > 0) {
            $("plan-badge").textContent = "Free trial";
            $("plan-title").textContent = s.daysLeft + (s.daysLeft === 1 ? " day left" : " days left");
            $("plan-msg").textContent = "Everything works during your " + s.trialDays + "-day trial. Unlock it for good with one purchase. No subscription.";
        } else {
            $("plan-badge").textContent = "Trial ended";
            $("plan-title").textContent = "Filtering is paused";
            $("plan-msg").textContent = "Unlock shortFilter with a one-time purchase to keep YouTube filtered. No subscription.";
        }
        $("buy").hidden = !!s.unlocked;
        $("restore").hidden = !!s.unlocked;
        $("buy").disabled = $("restore").disabled = !!s.busy;
        $("buy").textContent = s.busy ? "Please wait…" : ("Unlock forever" + (s.price ? " · " + s.price : ""));
    },
    notice(text) {
        const n = $("notice");
        n.textContent = text; n.hidden = false;
        clearTimeout(noticeTimer);
        noticeTimer = setTimeout(() => { n.hidden = true; }, 6000);
    }
};
