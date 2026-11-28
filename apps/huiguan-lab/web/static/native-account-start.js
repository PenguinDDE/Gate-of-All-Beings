"use strict";
(() => {
    const status = document.getElementById("status"), button = document.getElementById("continue");
    const fields = new URLSearchParams(location.search);
    const native = {state: fields.get("state"), challenge: fields.get("challenge")};
    if (fields.get("method") === "android_app_link") {
        native.method = "android_app_link";
    } else {
        native.port = Number(fields.get("port"));
    }
    history.replaceState(null, "", location.pathname);
    button.addEventListener("click", async () => {
        button.disabled = true;
        status.className = "status";
        status.textContent = "正在打开会馆…";
        try {
            const r = await fetch("/api/account/direct/start", {
                method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({intent:"login", native})
            });
            if (!r.ok) throw Object.assign(new Error(), {status: r.status});
            const out = await r.json();
            const url = new URL(out.authorization_url);
            if (url.protocol !== "https:" || url.pathname !== "/api/lab-auth/direct/approve") throw new Error();
            location.replace(url.href);
        } catch (error) {
            status.className = "status error";
            status.textContent = (error.status === 400 ? "这个登录链接已失效，请回到游戏重新点登录。"
                : error.status === 429 ? "登录的人有点多，请几秒后再点一次。"
                : "暂时无法连接会馆，请稍后再点一次。") + `（错误码 S-${error.status || "NET"}）`;
            button.disabled = false;
        }
    });
})();
