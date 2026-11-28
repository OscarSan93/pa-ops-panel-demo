/* PA Ops Panel — demo. Everything here is fictional and runs in the browser (no server, no real systems). */
const D = window.DEMO;
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const money = n => n == null ? "—" : "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const TYPE = { loan: "Loan", hardship: "Hardship", in_service: "In-service", separation_cash: "Separation · cash", separation_rollover: "Separation · rollover" };
const state = { results: {}, holds: new Set(), history: [], sec: "start" };

/* ---------- rules engine (same rules as the README) ---------- */
const NEOBANKS = ["Chime", "Cash App"];
function review(r) {
  const checks = [];
  const add = (ok, label, code, hard) => checks.push({ ok, label, code, hard });
  const sep = r.request_type.startsWith("separation");
  if (["loan", "hardship", "in_service"].includes(r.request_type))
    add(r.employment_status === "active", `Employment status: ${r.employment_status} (needs active for ${TYPE[r.request_type]})`, "TERMINATED_ONLY_SEPARATION", true);
  if (sep) add(r.employment_status === "terminated", `Employment status: ${r.employment_status} (needs terminated for separation)`, "ACTIVE_CANNOT_SEPARATE", true);
  add(r.amount_requested <= r.max_available, `Amount ${money(r.amount_requested)} vs max available ${money(r.max_available)}`, "OVER_MAX", false);
  if (r.routing_number) add(r.routing_number.length === 9, `Routing number has ${r.routing_number.length} digits`, "ROUTING_NOT_9_DIGITS", true);
  if (r.request_type === "loan" && r.bank_name) add(!NEOBANKS.includes(r.bank_name), `Bank: ${r.bank_name}${NEOBANKS.includes(r.bank_name) ? " (app-only bank)" : " (physical bank)"}`, "NEOBANK_LOAN", true);
  if (r.w4r_withholding_pct != null) add(r.w4r_withholding_pct >= 20, `W-4R federal withholding ${r.w4r_withholding_pct}%`, "W4R_BELOW_20", false);
  if (r.request_type === "separation_rollover") add(r.age < 73, `Age ${r.age}${r.age >= 73 ? " → RMD check required before rollover" : " (no RMD yet)"}`, "RMD_CHECK", false);
  add(true, `Vesting (${r.vesting_rule}): employer money ${r.vested_pct_employer}% vested after ${r.years_of_service} yrs`, "", false);
  const fails = checks.filter(c => !c.ok);
  const verdict = fails.some(c => c.hard) ? "reject" : fails.length ? "review" : "ready";
  return { checks, verdict, issues: fails.map(c => c.code) };
}
const VERDICT = { ready: ["✅ Ready to approve", "ok"], review: ["⚠️ Check before approving", "warn"], reject: ["❌ Resubmission needed", "bad"] };
function note(r, rv) {
  const lines = rv.checks.map(c => `${c.ok ? "✅" : c.hard ? "❌" : "⚠️"} ${c.label}`);
  const fix = { OVER_MAX: "Process at the maximum available amount.", W4R_BELOW_20: "Cash distribution: withholding below the 20% default → contact participant.", ROUTING_NOT_9_DIGITS: "Ask the participant for a valid 9-digit routing number.", NEOBANK_LOAN: "Loans can't go to app-only banks → resubmit with a physical bank.", TERMINATED_ONLY_SEPARATION: "Terminated participants can only request separation (cash or rollover).", ACTIVE_CANNOT_SEPARATE: "Admin shows ACTIVE → verify the termination date before approving.", RMD_CHECK: "Confirm this year's RMD was taken before the rollover." };
  const todo = rv.issues.map(i => "• " + fix[i]).join("\n");
  return `${TYPE[r.request_type]} — ${r.first_name} ${r.last_name} · ${r.plan_name} · ${r.participant_id}\nRequest ${r.request_id} received ${r.received_at} (SLA ${r.sla_due})\n\n${lines.join("\n")}\n\nVerdict: ${VERDICT[rv.verdict][0]}${todo ? "\n\nCorrections needed:\n" + todo : ""}\n\n— posted as an INTERNAL note. A human approves in the recordkeeper.`;
}

/* ---------- job runner with Pause / Resume / Stop ---------- */
let job = null;
async function runJob(title, steps) {
  if (job && !job.done) { toast("Another run is in progress — pause or stop it first."); return; }
  job = { title, paused: false, stopped: false, done: false };
  const bar = $("#runbar"), log = $("#rb-log");
  bar.classList.remove("hidden"); $("#rb-title").textContent = title; log.textContent = ""; setState("Running", "info"); $("#rb-prog").style.width = "0%";
  $("#rb-pause").textContent = "⏸ Pause"; $("#rb-pause").disabled = false;
  const t0 = Date.now(); let i = 0;
  for (const s of steps) {
    while (job.paused && !job.stopped) await sleep(150);
    if (job.stopped) { line("■ Stopped by the operator. Run again to continue with the ones not done."); break; }
    const out = await s();
    if (out) line(out);
    $("#rb-prog").style.width = (++i / steps.length * 100) + "%";
  }
  job.done = true; $("#rb-pause").disabled = true;
  if (!job.stopped) setState("Done", "ok");
  state.history.unshift({ title, when: new Date().toLocaleTimeString(), secs: Math.round((Date.now() - t0) / 1000), result: job.stopped ? "stopped" : "done" });
  return !job.stopped;
}
async function gate() { while (job && job.paused && !job.stopped) await sleep(150); }
function line(s) { const l = $("#rb-log"); l.textContent += s + "\n"; l.scrollTop = l.scrollHeight; }
function setState(t, c) { const p = $("#rb-state"); p.textContent = t; p.className = "pill " + c; }
$("#rb-pause").onclick = () => { if (!job || job.done) return; job.paused = !job.paused; $("#rb-pause").textContent = job.paused ? "▶ Resume" : "⏸ Pause"; setState(job.paused ? "Paused — frozen at this step" : "Running", job.paused ? "warn" : "info"); line(job.paused ? "⏸ PAUSED (a call came in) — other buttons are free" : "▶ RESUMED — continuing from the same step"); };
$("#rb-stop").onclick = () => { if (job && !job.done) { job.stopped = true; job.paused = false; setState("Stopped", "bad"); } };
$("#rb-close").onclick = () => { if (job && !job.done) return toast("Stop the run first."); $("#runbar").classList.add("hidden"); };

/* ---------- sections ---------- */
const SECTIONS = {
  start: { t: "Start of day", s: "Runs on its own when the laptop wakes up; buttons are here if you need them again.", r: renderStart },
  participant: { t: "Participant", s: "Look up a participant and send instructions from the macros as a ticket draft. (Module designed by a teammate, integrated into this panel.)", r: renderParticipant },
  calls: { t: "📞 Calls today", s: "Phone-call summaries matched to the right participant.", r: renderCalls },
  rk: { t: "Recordkeeper", s: "Daily pending report: loans, in-service, hardship and separation requests.", r: renderRK },
  es: { t: "E-Signature", s: "Signed forms waiting for review, oldest first, with the 24 h SLA.", r: renderES },
  all: { t: "All", s: "Every action in one place.", r: renderAll },
  maint: { t: "Maintenance", s: "Logins, playbook sync and run history.", r: renderMaint },
};
function go(sec) {
  state.sec = sec;
  document.querySelectorAll("#nav a").forEach(a => a.classList.toggle("on", a.dataset.s === sec));
  $("#sec-title").textContent = SECTIONS[sec].t; $("#sec-sub").textContent = SECTIONS[sec].s;
  $("#content").innerHTML = ""; SECTIONS[sec].r($("#content"));
  history.replaceState(null, "", "#" + sec);
}
$("#nav").innerHTML = Object.entries(SECTIONS).map(([k, v]) => `<a href="#${k}" data-s="${k}">${v.t}</a>`).join("");
$("#nav").onclick = e => { const a = e.target.closest("a"); if (a) { e.preventDefault(); go(a.dataset.s); } };

function card(tag, title, desc, inner) { return `<div class="card"><div class="tag">${tag}</div><h3>${title}</h3><p>${desc}</p>${inner}</div>`; }

function renderStart(el) {
  el.innerHTML = `<div class="grid">
  ${card("Start of day", "Open work tabs", "Opens the work browser with the sites for your role. Keeps your tabs; adds only what is missing.", `<button class="btn" id="b-tabs">Run</button>`)}
  ${card("Start of day", "Download today's report", "Pulls the daily pending-approvals report. If the cloud login expired, it opens the login and retries by itself.", `<button class="btn" id="b-rep">Run</button>`)}
  ${card("Recordkeeper", "Review today's full report", "One person at a time: ticket → recordkeeper data → rules → internal note. Then one summary list.", `<button class="btn green" id="b-batch2">Run batch (${D.today.length})</button>`)}
  </div>
  <div class="section card"><h2>How a morning looks</h2><p class="muted">Laptop on → report downloads → work window opens → "log in and say ready" → one button reviews everything → the operator only looks at ⚠️ / ❌ rows.</p></div>`;
  $("#b-tabs").onclick = () => runJob("Open work tabs", ["Recordkeeper portal", "E-signature", "Ticketing", "Admin portal"].map(s => async () => { await sleep(350); return `✓ ${s} tab ready (logged in)`; }));
  $("#b-rep").onclick = () => runJob("Download today's report", [
    async () => { await sleep(500); return "Cloud session OK"; },
    async () => { await sleep(700); return `Found Pending_${new Date().toISOString().slice(0, 10)}.xlsx`; },
    async () => { await sleep(400); return `✓ ${D.today.length} pending requests (loans, in-service, hardship, separation)`; }]);
  $("#b-batch2").onclick = batch;
}

async function reviewOne(r, quick) {
  const steps = [`Ticket: found open ticket for ${r.email}`, "Recordkeeper: participant opened (plan-first search)", "Max available + payment details read", "Admin: status, hire/term dates, payroll checked"];
  for (const s of steps) { await sleep(quick ? 60 : 160); await gate(); line("   · " + s); }
  const rv = review(r); state.results[r.request_id] = { r, rv };
  return `${VERDICT[rv.verdict][0].slice(0, 2)} ${r.last_name}, ${r.first_name} — ${TYPE[r.request_type]} → note posted`;
}
async function batch() {
  const list = D.today.filter(r => !state.holds.has(r.participant_id));
  const ordered = [...list.filter(r => !r.request_type.startsWith("separation")), ...list.filter(r => r.request_type.startsWith("separation"))];
  const ok = await runJob(`Review today's full report (${ordered.length})`, [
    async () => { await sleep(300); return `Order: loans / in-service / hardship first, then separations · ${state.holds.size} on hold skipped`; },
    ...ordered.filter(r => !state.results[r.request_id]).map(r => async () => { line(`▶ ${r.last_name}, ${r.first_name} (${r.request_id})`); return await reviewOne(r); })]);
  if (ok && state.sec === "rk") go("rk");
  if (ok) toast("Batch done — ticket list is in Recordkeeper approvals.");
}

function renderRK(el) {
  const done = Object.values(state.results);
  el.innerHTML = `<div class="grid">
  ${card("Recordkeeper", "Review today's full report", `${D.today.length} requests in today's demo report. Already reviewed: ${done.length}.`, `<button class="btn green" id="b-batch">Run batch</button>`)}
  ${card("Recordkeeper", "Review one participant", "Type a request or participant ID from the list below (e.g. " + D.today[0].participant_id + ").", `<div class="row"><input id="one-id" placeholder="Participant or request ID"><button class="btn" id="b-one">Review</button></div>`)}
  ${card("Recordkeeper", "Hold / release a participant", "People on hold are skipped by the batch (e.g. crypto still liquidating).", `<div class="row"><input id="hold-id" placeholder="Participant ID"><button class="btn outline" id="b-hold">Toggle hold</button></div><p class="small muted" id="holds">On hold: ${[...state.holds].join(", ") || "nobody"}</p>`)}
  </div>
  <div class="section"><h2>Ticket list</h2><p class="muted small">Click a row to read the internal note that was posted.</p>
  <table><thead><tr><th>Name</th><th>Plan</th><th>Type</th><th>Amount</th><th>Verdict</th></tr></thead><tbody>
  ${D.today.map(r => { const x = state.results[r.request_id]; const v = x ? VERDICT[x.rv.verdict] : ["not reviewed yet", ""];
    return `<tr class="click" data-id="${r.request_id}"><td>${esc(r.last_name)}, ${esc(r.first_name)}${state.holds.has(r.participant_id) ? ' <span class="pill warn">hold</span>' : ""}<br><span class="small muted">${r.participant_id} · ${r.request_id}</span></td><td>${esc(r.plan_name)}</td><td>${TYPE[r.request_type]}</td><td>${money(r.amount_requested)}</td><td><span class="pill ${v[1]}">${v[0]}</span></td></tr>`; }).join("")}
  </tbody></table></div>`;
  $("#b-batch").onclick = batch;
  $("#b-one").onclick = async () => {
    const id = $("#one-id").value.trim(); const r = D.today.find(x => x.participant_id === id || x.request_id === id) || D.all.find(x => x.participant_id === id || x.request_id === id);
    if (!r) return toast("No request found for that ID.");
    if (!D.today.includes(r)) D.today.push(r);
    const ok = await runJob(`Review one: ${r.first_name} ${r.last_name}`, [async () => await reviewOne(r)]);
    if (ok) { go("rk"); showNote(r.request_id); }
  };
  $("#b-hold").onclick = () => { const id = $("#hold-id").value.trim(); if (!id) return; state.holds.has(id) ? state.holds.delete(id) : state.holds.add(id); go("rk"); };
  el.querySelectorAll("tr.click").forEach(tr => tr.onclick = () => showNote(tr.dataset.id));
}
function showNote(id) {
  const r = D.all.find(x => x.request_id === id) || D.today.find(x => x.request_id === id);
  const x = state.results[id];
  if (!x) return modal(`<h2>${esc(r.first_name)} ${esc(r.last_name)}</h2><p class="muted">Not reviewed yet. Run the batch or "Review one participant".</p>`);
  const agree = x.rv.verdict === r.expected_verdict;
  modal(`<h2>Internal note · ${esc(r.request_id)}</h2><div class="note">${esc(note(r, x.rv))}</div><p class="small muted">Eval: answer key says <b>${r.expected_verdict}</b> → ${agree ? "✅ match" : "❌ mismatch"}</p>`);
}

function renderParticipant(el) {
  el.innerHTML = `<div class="card"><div class="tag">Participant</div><div class="row"><input id="p-q" placeholder="Participant ID or name (try ${D.people[3].id} or ${D.people[3].name.split(" ")[0]})"><button class="btn" id="p-find">Find</button><button class="btn outline" id="p-clear">Clear</button></div><div id="p-out" class="section"></div></div>`;
  const find = () => {
    const q = $("#p-q").value.trim().toLowerCase(); if (!q) return;
    const p = D.people.find(x => x.id.toLowerCase() === q) || D.people.find(x => x.name.toLowerCase().includes(q));
    if (!p) return $("#p-out").innerHTML = `<p class="muted">No participant found.</p>`;
    const ini = p.name.split(" ").map(s => s[0]).join("");
    $("#p-out").innerHTML = `<div class="pcard"><div class="avatar">${ini}</div><div><h2>${esc(p.name)}</h2><div class="muted">ppt ${p.id} · ${esc(p.email)}</div></div><div style="margin-left:auto"><span class="pill ${p.status === "terminated" ? "warn" : "ok"}">${p.status === "terminated" ? "Terminated " + p.term_date : "Active"}</span></div></div>
    <div class="kv"><div><small>Company / plan</small>${esc(p.plan)}</div><div><small>Balance</small>${money(p.balance)}</div><div><small>Age</small>${p.age}</div><div><small>Record keeper</small>Demo Trust Co. (recordkeeper)</div></div>
    <div class="steps" id="wiz"></div>`;
    wizard(p);
  };
  $("#p-find").onclick = find; $("#p-q").onkeydown = e => e.key === "Enter" && find();
  $("#p-clear").onclick = () => { $("#p-q").value = ""; $("#p-out").innerHTML = ""; };
}
function wizard(p) {
  const w = { lang: null, need: null, action: null };
  const term = p.status === "terminated";
  const ACT = term ? [["rollover", "🔁 Rollover"], ["cash", "💵 Cash withdrawal"], ["both", "🔁+💵 Both"]] : [["loan", "🏦 Loan"], ["hardship", "🆘 Hardship"], ["in_service", "💼 In-service"]];
  const draw = () => {
    $("#wiz").innerHTML = `
    <div class="step ${w.lang ? "done" : ""}"><b>1 · Email language</b><div class="row" style="margin-top:8px">${["English", "Spanish"].map(l => `<button class="choice ${w.lang === l ? "sel" : ""}" data-lang="${l}">${l === "English" ? "🇺🇸" : "🇪🇸"} ${l}</button>`).join("")}</div></div>
    ${w.lang ? `<div class="step ${w.need ? "done" : ""}"><b>2 · What do they need?</b><div class="row" style="margin-top:8px">
      <button class="choice ${term ? "bad" : "ok"} ${w.need === "active" ? "sel" : ""}" data-need="active">👤 Active participants<br><span class="small">${term ? "Admin says Terminated" : "✓ Admin: Active"}</span></button>
      <button class="choice ${term ? "ok" : "bad"} ${w.need === "term" ? "sel" : ""}" data-need="term">🚪 Terminated participants<br><span class="small">${term ? "✓ Admin: Terminated " + p.term_date : "Admin says Active"}</span></button></div></div>` : ""}
    ${w.need ? `<div class="step ${w.action ? "done" : ""}"><b>3 · What does the participant want to do?</b>${(w.need === "term") !== term ? `<p class="small" style="color:var(--red)">⚠️ That doesn't match the admin status — the panel warns before you send the wrong instructions.</p>` : ""}<div class="row" style="margin-top:8px">${(w.need === "term" ? [["rollover", "🔁 Rollover"], ["cash", "💵 Cash withdrawal"], ["both", "🔁+💵 Both"]] : [["loan", "🏦 Loan"], ["hardship", "🆘 Hardship"], ["in_service", "💼 In-service"]]).map(([k, l]) => `<button class="btn ${w.action === k ? "" : "outline"}" data-act="${k}">${l}</button>`).join("")}</div></div>` : ""}
    ${w.action ? `<div class="step"><b>4 · Email preview</b> <span class="small muted">(click the text to edit)</span><div class="small muted" style="margin:6px 0">To <b>${esc(p.email)}</b> · Subject <b>${subject(w)}</b></div><div class="email" contenteditable="true">${esc(email(p, w))}</div><div class="row" style="margin-top:10px"><button class="btn" id="mk-draft">Create ticket draft</button><span class="small muted">Never sent automatically — a human sends it.</span></div></div>` : ""}`;
    $("#wiz").onclick = e => {
      const b = e.target.closest("[data-lang],[data-need],[data-act],#mk-draft"); if (!b) return;
      if (b.dataset.lang) { w.lang = b.dataset.lang; } else if (b.dataset.need) { w.need = b.dataset.need; w.action = null; } else if (b.dataset.act) { w.action = b.dataset.act; } else { toast(`Draft saved on a new ticket for ${p.name} (demo).`); return; }
      draw();
    };
  };
  draw();
}
function subject(w) { const m = { rollover: "Outgoing Rollover | Instructions", cash: "Cash Distribution | Instructions", both: "Rollover + Cash Distribution | Instructions", loan: "401(k) Loan | Instructions", hardship: "Hardship Withdrawal | Instructions", in_service: "In-Service Withdrawal | Instructions" }; return (w.lang === "Spanish" ? "[ES] " : "") + m[w.action]; }
function email(p, w) {
  const first = p.name.split(" ")[0];
  const what = { rollover: "your 401(k) rollover", cash: "your cash distribution", both: "your rollover and cash distribution", loan: "your 401(k) loan", hardship: "your hardship withdrawal", in_service: "your in-service withdrawal" }[w.action];
  if (w.lang === "Spanish") return `Hola ${first},\n\nGracias por tu llamada de hoy. Con gusto te ayudo con ${what}.\n\nOpción 1: Hazlo en línea\n1. Inicia sesión en el portal\n2. Ve a Loans and Distributions\n3. Elige la opción correspondiente y sigue los pasos\n\nOpción 2: Formulario electrónico\nTe enviamos el formulario para firmar. Una vez lo envíes, nuestro equipo lo revisa y procesa.\n\nTiempos: la revisión toma 1 a 2 días hábiles.\n\nSaludos,\nParticipant Advisory`;
  return `Hello ${first},\n\nThank you for your call today. As discussed, I'm happy to help you with ${what}.\n\nOption 1: Complete it online\n1. Log in to the participant portal\n2. Go to Loans and Distributions\n3. Select the matching option and click Get Started\n\nOption 2: Complete the e-signature form\nIf you prefer, fill out the form we sent you. Once submitted, our team will review and process it.\n\nTiming: review takes 1 to 2 business days.${w.action === "rollover" || w.action === "both" ? "\nFor wires, the receiving institution's sub-account number is required." : ""}\n\nBest regards,\nParticipant Advisory`;
}

function renderCalls(el) {
  el.innerHTML = `<table><thead><tr><th>Time</th><th>Ticket</th><th>Who called (match)</th><th>Summary</th><th></th></tr></thead><tbody>
  ${D.calls.map((c, i) => `<tr><td>${c.time}</td><td>${c.ticket}</td><td><b>${esc(c.caller)}</b><br><span class="small muted">${esc(c.plan)} · ${c.ppt}</span><br><span class="pill ${c.match === "likely" ? "ok" : "warn"}">${c.match === "likely" ? "Likely · last 4 + DOB ✔" : "Not sure · 2 candidates"}</span></td><td class="small">${esc(c.summary)}</td><td><div class="row"><button class="btn sm" data-a="${i}" ${c.match !== "likely" ? "disabled title='Confirm the person first'" : ""}>Assign</button><button class="btn sm ghost" data-c="${i}">Close</button></div></td></tr>`).join("")}
  </tbody></table><p class="small muted section">Matching uses several identifiers (last 4 of SSN compared by hash, date of birth compared silently, email, employer). It assigns only when almost sure; otherwise it leaves a note for a human.</p>`;
  el.onclick = e => { const a = e.target.closest("[data-a]"), c = e.target.closest("[data-c]"); if (a) toast(`${D.calls[a.dataset.a].ticket} assigned to ${D.calls[a.dataset.a].caller} (demo).`); if (c) toast(`${D.calls[c.dataset.c].ticket} closed (demo).`); };
}

function renderES(el) {
  const sla = h => { const left = 24 - h; return left <= 0 ? `<span class="pill bad">overdue ${-left} h</span>` : left <= 6 ? `<span class="pill warn">due in ${left} h</span>` : `<span class="pill ok">due in ${left} h</span>`; };
  el.innerHTML = `<div class="grid">
  ${card("E-signature", "Full review (start to finish)", "Reads the signed PDF (checkboxes, typed values, W-4R page), applies the rules and posts the note.", `<button class="btn green" id="es-all">Review whole queue</button>`)}
  ${card("E-signature", "Process ALL approver-signed forms", "Creates the trustee case, attaches the form, closes the ticket and sets a reminder. Never opens a duplicate case.", `<button class="btn" id="es-signed">Run</button>`)}
  </div>
  <div class="section"><h2>Queue (oldest → newest)</h2><table><thead><tr><th>#</th><th>Ticket</th><th>Document</th><th>Participant</th><th>Signed by</th><th>SLA</th><th></th></tr></thead><tbody>
  ${D.rs.map((f, i) => `<tr><td>${i + 1}</td><td>${f.ticket}</td><td>${esc(f.doc)}</td><td>${esc(f.name)}<br><span class="small muted">${esc(f.plan)}</span></td><td>${f.signer === "approver" ? '<span class="pill info">Approver ✔</span>' : "Participant"}</td><td>${sla(f.created_h)}</td><td><button class="btn sm" data-rv="${i}">${f.signer === "approver" ? "Process" : "Review"}</button></td></tr>`).join("")}
  </tbody></table></div>`;
  el.onclick = async e => {
    const b = e.target.closest("[data-rv]"); if (b) return esReview(D.rs[b.dataset.rv]);
    if (e.target.id === "es-all") await runJob("Full review — whole queue", D.rs.filter(f => f.signer === "participant").map(f => async () => { await sleep(250); return `${f.issues.length ? "⚠️" : "✅"} ${f.ticket} ${f.doc} — ${f.issues.length ? f.issues.length + " correction(s)" : "everything OK"}`; }));
    if (e.target.id === "es-signed") await runJob("Process approver-signed forms", D.rs.filter(f => f.signer === "approver").map(f => async () => { await sleep(400); return `✓ ${f.ticket} → trustee case created, form attached, ticket Solved, reminder set`; }));
  };
}
async function esReview(f) {
  if (f.signer === "approver") { await runJob(`Process ${f.ticket}`, [async () => { await sleep(500); return "Trustee case created (subject: Completed form: " + f.name + ")"; }, async () => { await sleep(400); return "Form attached · ticket Solved · reminder for tomorrow morning"; }]); return; }
  const blocked = f.status === "terminated" && /Hardship|Loan|In-Service/.test(f.doc);
  await runJob(`Review ${f.ticket}`, ["Form images rendered (SSN covered)", "Admin data + reported-by set", "Recordkeeper statement read (sources, vesting)", "Rules applied"].map(s => async () => { await sleep(300); return "· " + s; }));
  const issues = blocked ? ["❌ Participant is TERMINATED — only separation (cash/rollover) is allowed. Do not prepare."] : f.issues.map(i => "⚠️ " + i);
  modal(`<h2>${f.ticket} · ${esc(f.doc)}</h2><div class="note">${esc(`${f.name} · ${f.plan} · ${f.ppt}\n\n✅ Name matches admin\n✅ Last 4 of SSN match\n✅ Signature and date present\n${issues.join("\n")}\n\n${issues.length ? "Corrections needed:\n" + issues.map(x => "• " + x.slice(2)).join("\n") : "✅ everything is OK on this ticket"}`)}</div>
  ${blocked ? "" : `<div class="row" style="margin-top:12px"><button class="btn" id="prep">Prepare for approver</button><span class="small muted">Fills only empty boxes and stops before "Send".</span></div>`}`);
  const p = $("#prep"); if (p) p.onclick = async () => { closeModal(); await runJob(`Prepare ${f.ticket} for approver`, ["Document opened in e-signature", "Empty boxes filled (name, plan, hours)", f.issues.some(i => i.includes("W-4R")) ? "W-4R: 'Default' written over line 2" : "W-4R complete", "⏹ Stopped on Place Fields — a human clicks Send"].map(s => async () => { await sleep(450); return "· " + s; })); };
}

function renderAll(el) {
  el.innerHTML = `<div class="grid">${[["start", "Open work tabs / Download report"], ["participant", "Participant lookup + email wizard"], ["calls", "Calls today"], ["rk", "Batch review / one participant / holds"], ["es", "E-signature review / prepare / process signed"], ["maint", "Check logins / sync playbook / history"]]
    .map(([k, t]) => card(SECTIONS[k].t, t, SECTIONS[k].s, `<button class="btn outline" data-go="${k}">Open</button>`)).join("")}</div>`;
  el.onclick = e => { const b = e.target.closest("[data-go]"); if (b) go(b.dataset.go); };
}
function renderMaint(el) {
  el.innerHTML = `<div class="grid">
  ${card("Maintenance", "Check logins", "Confirms every work site is logged in (≈10 s) and says which tab needs a login.", `<button class="btn" id="m-chk">Run</button>`)}
  ${card("Maintenance", "Update playbook folder", "Copies scripts, rules and memory to the shared playbook (one-way) so teammates stay in sync.", `<button class="btn" id="m-sync">Run</button>`)}
  </div><div class="section"><h2>Run history</h2>${state.history.length ? `<table><thead><tr><th>When</th><th>Run</th><th>Time</th><th>Result</th></tr></thead><tbody>${state.history.map(h => `<tr><td>${h.when}</td><td>${esc(h.title)}</td><td>${h.secs}s</td><td>${h.result}</td></tr>`).join("")}</tbody></table>` : `<p class="muted">No runs yet in this session.</p>`}</div>`;
  $("#m-chk").onclick = () => runJob("Check logins", ["Recordkeeper", "E-signature", "Ticketing", "Admin portal", "Trustee portal"].map(s => async () => { await sleep(250); return `✓ ${s}: logged in`; }));
  $("#m-sync").onclick = () => runJob("Update playbook folder", [async () => { await sleep(500); return "Preview: 3 scripts, 2 rules changed"; }, async () => { await sleep(600); return "✓ Synced (live → playbook only)"; }]);
}

/* ---------- PA Assistant (demo, keyword answers) ---------- */
const KB = [
  [/reject|resubmi|❌/i, "A request is ❌ when a hard rule fails: wrong employment status for the request type, a routing number that isn't 9 digits, or a loan to an app-only bank. The note says exactly what the participant must fix."],
  [/rmd|73|75/i, "RMD rule: on every rollover, if the participant turns 73 this year (75 if born 1960 or later), we confirm this year's required minimum distribution was taken before approving."],
  [/max|loan/i, "Max loan = the lower of $50,000 minus outstanding loans, or 50% of the vested balance minus outstanding loans. Over the max → processed at the maximum available."],
  [/w-?4r|withhold|tax/i, "Cash distributions default to 20% federal withholding. Below 20% → ⚠️ the participant is contacted; blank line 2 → 'Default' is written over it before the approver signs."],
  [/vest/i, "Employee money is always 100% vested. Employer money follows the plan schedule (cliff or graded) by years of service — the panel checks it even when the recordkeeper shows 100%."],
  [/pause|call/i, "If a call comes in, press ⏸ Pause: the run freezes exactly where it is and other buttons stay usable. ▶ Resume continues from the same person."],
  [/safe|ssn|privacy|secur/i, "Safety by design: full SSNs are never shown (last 4 compared by hash), passwords and bank account numbers are never typed by the automation, nothing is approved or sent without a human."],
];
function aiReply(q) { const hit = KB.find(([re]) => re.test(q)); return hit ? hit[1] : "In the real panel I answer from the team's rules and can run allow-listed scripts. In this demo try: reject, RMD, max loan, W-4R, vesting, pause, safety."; }
$("#ai-btn").onclick = () => { $("#ai").classList.toggle("hidden"); if (!$("#ai-log").children.length) addMsg("bot", "Hi! I'm the PA Assistant (demo). Ask me about a rule or what a verdict means."); $("#ai-in").focus(); };
$("#ai-x").onclick = () => $("#ai").classList.add("hidden");
$("#ai-form").onsubmit = async e => { e.preventDefault(); const q = $("#ai-in").value.trim(); if (!q) return; $("#ai-in").value = ""; addMsg("me", q); await sleep(400); addMsg("bot", aiReply(q)); };
function addMsg(who, t) { const d = document.createElement("div"); d.className = "msg " + who; d.textContent = t; $("#ai-log").appendChild(d); $("#ai-log").scrollTop = 1e9; }

/* ---------- helpers ---------- */
function modal(html) { $("#modal-body").innerHTML = html; $("#modal").classList.remove("hidden"); }
function closeModal() { $("#modal").classList.add("hidden"); }
$("#modal-x").onclick = closeModal; $("#modal").onclick = e => { if (e.target.id === "modal") closeModal(); };
let tt; function toast(t) { const el = $("#toast"); el.textContent = t; el.classList.remove("hidden"); clearTimeout(tt); tt = setTimeout(() => el.classList.add("hidden"), 2600); }

const fromHash = () => { const h = location.hash.slice(1); go(h in SECTIONS ? h : "start"); };
window.addEventListener("hashchange", () => { if (location.hash.slice(1) !== state.sec) fromHash(); });
fromHash();
$("#upd").onclick = () => toast("Panel is up to date (demo).");
$("#gacc").onclick = () => toast("Google access OK (demo).");
if (/[?&]preview/.test(location.search)) { D.today.forEach(r => { state.results[r.request_id] = { r, rv: review(r) }; }); go("rk"); const g = document.querySelector("#content .grid"); if (g) g.style.display = "none"; document.querySelector(".demo-banner").style.display = "none"; }
