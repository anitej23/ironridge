import { CONFIG, isDemo, callFunction } from "./config.js";

const params = new URLSearchParams(location.search);
const id = params.get("id") || "";
const token = params.get("t") || "";
const form = document.getElementById("feedback-form");
const err = document.getElementById("fb-error");
const btn = document.getElementById("fb-btn");

// Remove the secret token from the address bar and browser history
if (token) history.replaceState(null, "", location.pathname);

if (isDemo()) document.getElementById("demo-msg").classList.add("show");
else if (!id || !token) {
  err.textContent = "This feedback link is incomplete. Please use the link from your text or email.";
  err.classList.add("show");
  btn.disabled = true;
}

function done(score) {
  form.hidden = true;
  document.getElementById("fb-done").hidden = false;
  if (score >= 4 && CONFIG.GOOGLE_REVIEW_URL) {
    document.getElementById("review-ask").hidden = false;
    const a = document.getElementById("review-link");
    a.href = CONFIG.GOOGLE_REVIEW_URL;
    a.hidden = false;
  }
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  err.classList.remove("show");
  const fd = new FormData(form);
  const score = Number(fd.get("score"));
  if (!score) {
    err.textContent = "Please pick a rating from 1 to 5.";
    err.classList.add("show");
    return;
  }
  if (isDemo()) return done(score);

  btn.disabled = true;
  btn.textContent = "Sending...";
  try {
    await callFunction("submit-feedback", { id, token, score, comment: fd.get("comment") || "" });
    done(score);
  } catch (e2) {
    err.textContent = e2.message;
    err.classList.add("show");
    btn.disabled = false;
    btn.textContent = "Send feedback";
  }
});
