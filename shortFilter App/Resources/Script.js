// Opens YouTube in Safari through the app (WKWebView can't leave the app on its own).
document.getElementById("open-youtube").addEventListener("click", () => {
    try {
        webkit.messageHandlers.controller.postMessage("open-youtube");
    } catch (e) {
        location.href = "https://m.youtube.com/";
    }
});
