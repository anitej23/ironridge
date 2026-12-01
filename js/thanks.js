const params = new URLSearchParams(location.search);
if (params.get("demo")) document.getElementById("demo-note").hidden = false;
if (params.get("photos") === "failed") document.getElementById("photo-note").classList.add("show");
