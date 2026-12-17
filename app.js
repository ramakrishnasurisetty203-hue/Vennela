(() => {
  "use strict";

  // OPTIONAL: Paste your Google AI Studio key inside the quotes (keep private)
  const API_KEY = "PASTE_YOUR_AI_STUDIO_KEY_HERE";

  const $ = id => document.getElementById(id);
  const MEM_KEY = "vennela_memory_v4";
  const NOTES_KEY = "vennela_notes_v4";
  const TASKS_KEY = "vennela_tasks_v4";
  const MAX_IMG = 8 * 1024 * 1024;
  const MOODS = ["playful", "comfort", "focus"];

  const loadArr = k => {
    try { const a = JSON.parse(localStorage.getItem(k) || "[]"); return Array.isArray(a) ? a : []; }
    catch { return []; }
  };

  const S = {
    mode: "agent", tts: true, sfx: true, wake: false, busy: false, abort: null,
    core: "idle", hist: [], summary: "", img: null, timers: [],
    cam: null, rec: null, actx: null,
    memory: loadArr(MEM_KEY),
    notes: loadArr(NOTES_KEY),
    tasks: loadArr(TASKS_KEY)
  };

  // Mobile tabs & API key bootstrap
  document.querySelectorAll(".tabs button").forEach(b => {
    b.onclick = () => {
      document.querySelectorAll(".tabs button").forEach(x => x.classList.toggle("active", x === b));
      document.querySelectorAll(".grid > .panel").forEach(p => p.classList.toggle("m-on", p.dataset.panel === b.dataset.tab));
    };
  });

  if (API_KEY && API_KEY !== "PASTE_YOUR_AI_STUDIO_KEY_HERE") {
    $("apiKey").value = API_KEY;
  } else {
    try {
      const k = sessionStorage.getItem("vennela_key");
      if (k) $("apiKey").value = k;
      $("apiKey").onchange = () => {
        const v = $("apiKey").value.trim();
        v ? sessionStorage.setItem("vennela_key", v) : sessionStorage.removeItem("vennela_key");
      };
    } catch {}
  }

  // SFX + Arc Reactor Visualizer
  function beep(f, d = .08, type = "sine", g = .05) {
    if (!S.sfx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!S.actx) S.actx = new AC();
      if (S.actx.state === "suspended") S.actx.resume();
      const o = S.actx.createOscillator(), gn = S.actx.createGain();
      o.type = type; o.frequency.setValueAtTime(f, S.actx.currentTime);
      gn.gain.setValueAtTime(g, S.actx.currentTime);
      gn.gain.exponentialRampToValueAtTime(.0001, S.actx.currentTime + d);
      o.connect(gn); gn.connect(S.actx.destination);
      o.start(); o.stop(S.actx.currentTime + d);
    } catch {}
  }

  const ctx2d = $("arc").getContext("2d");
  let ang = 0;
  const coreColor = () => ({
    listening: "#00ff9d", thinking: "#ffb000", streaming: "#00f0ff",
    speaking: "#a855f7", error: "#ff2a55"
  }[S.core] || getComputedStyle(document.body).getPropertyValue("--p").trim() || "#00f0ff");

  function setCore(st, lbl) {
    S.core = st;
    $("coreLbl").textContent = lbl || st.toUpperCase();
    $("coreLbl").style.color = coreColor();
  }

  (function loop() {
    const w = 210, c = 105, col = coreColor();
    ang += S.core === "thinking" ? .06 : S.core === "streaming" ? .045 : .015;
    ctx2d.clearRect(0, 0, w, w);
    const ring = (r, rot, lw, dash, alpha = 1) => {
      ctx2d.save(); ctx2d.translate(c, c); ctx2d.rotate(rot);
      ctx2d.strokeStyle = col; ctx2d.globalAlpha = alpha; ctx2d.lineWidth = lw; ctx2d.setLineDash(dash);
      ctx2d.beginPath(); ctx2d.arc(0, 0, r, 0, Math.PI * 2); ctx2d.stroke(); ctx2d.restore();
    };
    ring(88, ang, 2, [12, 8]);
    ring(66, -ang * 1.6, 3, [22, 10, 5, 10], .65);
    ctx2d.save(); ctx2d.translate(c, c); ctx2d.rotate(ang * 2.1);
    ctx2d.strokeStyle = col; ctx2d.lineWidth = 4.5;
    for (let k = 0; k < 6; k++) {
      ctx2d.beginPath(); ctx2d.arc(0, 0, 45, k * Math.PI / 3, k * Math.PI / 3 + .6); ctx2d.stroke();
    }
    ctx2d.restore();
    const rad = 22 + Math.sin(ang * 4.2) * (S.core === "speaking" ? 8 : S.core === "streaming" ? 6 : 2.5);
    const grd = ctx2d.createRadialGradient(c, c, 3, c, c, rad + 15);
    grd.addColorStop(0, "#fff"); grd.addColorStop(.45, col); grd.addColorStop(1, "rgba(0,0,0,0)");
    ctx2d.fillStyle = grd; ctx2d.beginPath(); ctx2d.arc(c, c, rad + 15, 0, Math.PI * 2); ctx2d.fill();
    requestAnimationFrame(loop);
  })();

  // Memory, Tasks, Notes, Timers & Audit Log
  function saveList(key, arr, renderFn) {
    try { localStorage.setItem(key, JSON.stringify(arr)); } catch {}
    renderFn();
  }

  function renderSimpleList(elId, cntId, arr, emptyTxt, onDel) {
    $(elId).textContent = ""; $(cntId).textContent = arr.length;
    if (!arr.length) {
      const d = document.createElement("div"); d.style.color = "var(--mut)"; d.textContent = emptyTxt;
      $(elId).appendChild(d); return;
    }
    arr.forEach((txt, idx) => {
      const r = document.createElement("div"); r.className = "litem";
      const t = document.createElement("span"); t.textContent = `${idx + 1}. ${txt}`;
      const b = document.createElement("button"); b.className = "btn danger"; b.style.padding = "2px 6px"; b.textContent = "X";
      b.onclick = () => onDel(idx);
      r.append(t, b); $(elId).appendChild(r);
    });
  }

  const renderMem = () => renderSimpleList("memList", "memCnt", S.memory, "Tell Vennela to remember a fact.", i => {
    S.memory.splice(i, 1); saveList(MEM_KEY, S.memory, renderMem);
  });
  const renderNotes = () => renderSimpleList("ntList", "ntCnt", S.notes, "Ask Vennela to save a note.", i => {
    S.notes.splice(i, 1); saveList(NOTES_KEY, S.notes, renderNotes);
  });

  function renderTasks() {
    $("taskList").textContent = ""; $("taskCnt").textContent = S.tasks.length;
    if (!S.tasks.length) {
      const d = document.createElement("div"); d.style.color = "var(--mut)"; d.textContent = "No tasks yet. Ask Vennela to add one.";
      $("taskList").appendChild(d); return;
    }
    S.tasks.forEach((task, idx) => {
      const r = document.createElement("div"); r.className = "litem";
      const t = document.createElement("span");
      t.textContent = `${task.done ? "✓" : "○"} ${idx + 1}. ${task.title}`;
      t.style.cursor = "pointer";
      if (task.done) { t.style.textDecoration = "line-through"; t.style.color = "var(--mut)"; }
      t.onclick = () => { S.tasks[idx].done = !S.tasks[idx].done; saveList(TASKS_KEY, S.tasks, renderTasks); };
      const b = document.createElement("button"); b.className = "btn danger"; b.style.padding = "2px 6px"; b.textContent = "X";
      b.onclick = () => { S.tasks.splice(idx, 1); saveList(TASKS_KEY, S.tasks, renderTasks); };
      r.append(t, b); $("taskList").appendChild(r);
    });
  }

  function renderTimers() {
    $("tmList").textContent = ""; $("tmCnt").textContent = S.timers.length;
    if (!S.timers.length) {
      const d = document.createElement("div"); d.style.color = "var(--mut)"; d.textContent = "No active timers.";
      $("tmList").appendChild(d); return;
    }
    const now = Date.now();
    S.timers.forEach(t => {
      const rem = Math.max(0, Math.ceil((t.end - now) / 1000));
      const r = document.createElement("div"); r.className = "litem";
      const l = document.createElement("span"); l.textContent = t.lbl;
      const v = document.createElement("strong");
      v.textContent = `${String(Math.floor(rem / 60)).padStart(2, "0")}:${String(rem % 60).padStart(2, "0")}`;
      r.append(l, v); $("tmList").appendChild(r);
    });
  }

  function logTool(name, info) {
    if ($("tLog").firstChild?.textContent === "Awaiting tool calls...") $("tLog").textContent = "";
    const d = document.createElement("div"); d.className = "litem";
    d.textContent = `[${new Date().toLocaleTimeString()}] ${name}: ${info}`;
    $("tLog").prepend(d);
  }

  function setMoodUI(m) {
    $("moodBadge").textContent = `MOOD: ${String(m).toUpperCase()}`;
  }

  function setProtocol(protocol) {
    const p = String(protocol || "NORMAL").toUpperCase();
    document.body.classList.remove("protocol-stealth", "protocol-alert");
    if (p === "STEALTH") document.body.classList.add("protocol-stealth");
    if (p === "ALERT") { document.body.classList.add("protocol-alert"); beep(220, .18, "sawtooth", .07); }
    $("protoBadge").textContent = p;
    return p;
  }

  renderMem(); renderTasks(); renderNotes();

  const toolCtx = {
    state: S,
    saveMemory: () => saveList(MEM_KEY, S.memory, renderMem),
    saveTasks: () => saveList(TASKS_KEY, S.tasks, renderTasks),
    saveNotes: () => saveList(NOTES_KEY, S.notes, renderNotes),
    addTimer: (sec, lbl) => { S.timers.push({ lbl, end: Date.now() + sec * 1000 }); renderTimers(); },
    setMoodUI,
    setProtocol,
    logTool,
    getTelemetry: () => ({
      time: new Date().toString(),
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      online: navigator.onLine,
      battery: $("tBat").textContent,
      threads: navigator.hardwareConcurrency || "n/a",
      viewport: `${innerWidth}x${innerHeight}`,
      mood: window.VENNELA.Persona.mood,
      tasks: S.tasks.length,
      timers: S.timers.length,
      notes: S.notes.length,
      memoryFacts: S.memory.length
    })
  };

  function tick() {
    $("tTime").textContent = new Date().toLocaleTimeString();
    $("tNet").textContent = navigator.onLine ? "ONLINE" : "OFFLINE";
    $("tNet").style.color = navigator.onLine ? "var(--ok)" : "var(--err)";
    $("tTurns").textContent = S.hist.length;
    const now = Date.now(); let hit = false;
    S.timers = S.timers.filter(t => {
      if (t.end <= now) {
        hit = true;
        beep(880, .2, "square", .07);
        setTimeout(() => beep(1174, .28, "square", .07), 220);
        sysMsg(`TIMER COMPLETE: ${t.lbl}`);
        speak(`Timer complete, Naveen: ${t.lbl}`);
        return false;
      }
      return true;
    });
    if (S.timers.length || hit) renderTimers();
  }
  setInterval(tick, 1000); tick();

  navigator.getBattery?.().then(b => {
    const up = () => { $("tBat").textContent = `${Math.round(b.level * 100)}%${b.charging ? " [CHG]" : ""}`; };
    up(); b.addEventListener("levelchange", up); b.addEventListener("chargingchange", up);
  }).catch(() => {});

  // XSS-Proof DOM Rendering + 1-Tap RUN for HTML Apps & Games
  function launchHtmlApp(code) {
    const blob = new Blob([code], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function renderFmt(box, txt) {
    box.textContent = "";
    const re = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
    let last = 0, m;
    while ((m = re.exec(txt)) !== null) {
      if (m.index > last) {
        const d = document.createElement("div"); d.className = "body";
        d.textContent = txt.slice(last, m.index).trim();
        if (d.textContent) box.appendChild(d);
      }
      const lang = (m[1] || "code").toLowerCase();
      const codeStr = m[2];
      const w = document.createElement("div"); w.className = "codebox";
      const h = document.createElement("div"); h.className = "codehd";
      const sp = document.createElement("span"); sp.textContent = lang.toUpperCase();
      const acts = document.createElement("div"); acts.style.display = "flex"; acts.style.gap = "5px";

      const isHtml = lang === "html" || lang === "htm" || /<!doctype html|<html/i.test(codeStr);
      if (isHtml) {
        const run = document.createElement("button");
        run.className = "btn active"; run.style.padding = "2px 7px"; run.textContent = "RUN";
        run.onclick = () => launchHtmlApp(codeStr);
        acts.appendChild(run);
      }

      const cp = document.createElement("button");
      cp.className = "btn"; cp.style.padding = "2px 7px"; cp.textContent = "COPY";
      cp.onclick = () => {
        navigator.clipboard?.writeText(codeStr);
        cp.textContent = "COPIED";
        setTimeout(() => { cp.textContent = "COPY"; }, 1200);
      };
      acts.appendChild(cp);
      h.append(sp, acts);

      const pre = document.createElement("pre"), cd = document.createElement("code");
      cd.textContent = codeStr; pre.appendChild(cd);
      w.append(h, pre); box.appendChild(w);
      last = re.lastIndex;
    }
    if (last < txt.length) {
      const d = document.createElement("div"); d.className = "body";
      d.textContent = txt.slice(last).trim();
      if (d.textContent) box.appendChild(d);
    }
  }

  function makeCard(role, imgUrl) {
    const c = document.createElement("div"); c.className = `msg ${role}`;
    const m = document.createElement("div"); m.className = "meta";
    const who = document.createElement("span"); who.textContent = role === "user" ? "NAVEEN" : "VENNELA";
    const ts = document.createElement("span"); ts.textContent = new Date().toLocaleTimeString();
    m.append(who, ts);
    const th = document.createElement("div"), bd = document.createElement("div"), sr = document.createElement("div");
    c.append(m, th, bd);
    if (imgUrl) { const im = document.createElement("img"); im.className = "mimg"; im.src = imgUrl; im.alt = "Optical frame"; c.appendChild(im); }
    c.appendChild(sr); $("feed").appendChild(c); $("feed").scrollTop = $("feed").scrollHeight;
    return { c, th, bd, sr };
  }

  function sysMsg(txt) {
    const d = document.createElement("div"); d.className = "msg sys"; d.textContent = `[SYSTEM] ${txt}`;
    $("feed").appendChild(d); $("feed").scrollTop = $("feed").scrollHeight;
  }

  function speak(raw) {
    if (!S.tts || !("speechSynthesis" in window)) return;
    try { S.rec?.abort(); } catch {}
    speechSynthesis.cancel();
    const clean = raw
      .replace(/```[\s\S]*?```/g, " Code is ready on your screen. ")
      .replace(/[*_`#>~]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 720);
    if (!clean) return;
    const u = new SpeechSynthesisUtterance(clean);
    u.rate = 1.0; u.pitch = 1.08;
    const voices = speechSynthesis.getVoices?.() || [];
    const pref = voices.find(v => /en/i.test(v.lang) && /female|samantha|aria|zira|google us english|google uk english female/i.test(v.name));
    if (pref) u.voice = pref;
    u.onstart = () => setCore("speaking", "VOICE OUTPUT");
    const done = () => {
      setCore("idle", "VENNELA ONLINE");
            if (S.wake && !S.busy) setTimeout(() => S.wake && !speechSynthesis.speaking && listen(true), 350);
    };
    u.onend = done; u.onerror = done;
    speechSynthesis.speak(u);
  }

  // Main Chat Transmission (Powered by Brain.js)
  async function transmit(override) {
    if (S.busy) { S.abort?.abort(); return; }
    const key = $("apiKey").value.trim();
    const model = $("model").value;
    const txt = (override ?? $("prompt").value).trim();

    if (!key || key === "PASTE_YOUR_AI_STUDIO_KEY_HERE") {
      sysMsg("Enter your Gemini API key first."); setCore("error", "KEY MISSING"); return;
    }
    if (!txt && !S.img) return;

    S.busy = true; S.abort = new AbortController();
    $("sendBtn").textContent = "ABORT"; $("sendBtn").classList.remove("active"); $("sendBtn").classList.add("danger");
    $("prompt").value = ""; beep(620, .06);
    setCore("thinking", "PROCESSING..."); $("linkBadge").textContent = "ACTIVE";

    const uParts = [];
    if (txt) uParts.push({ text: txt });
    let prevImg = null;
    if (S.img) {
      uParts.push({ inlineData: { mimeType: S.img.mime, data: S.img.data } });
      prevImg = S.img.url; clearAtt();
    }

    const uCard = makeCard("user", prevImg);
    renderFmt(uCard.bd, txt || "[Optical frame transmitted]");
    const snap = S.hist.length;
    S.hist.push({ role: "user", parts: uParts });

    const rCard = makeCard("vennela");
    const live = document.createElement("div"); live.className = "body"; live.textContent = "…";
    rCard.bd.appendChild(live);

    try {
      const comp = await window.VENNELA.Brain.compactHistory({
        key, history: S.hist, summary: S.summary, signal: S.abort.signal
      });
      if (comp.compacted) {
        S.hist = comp.history; S.summary = comp.summary;
        logTool("context", "Older turns condensed");
      }

      const res = await window.VENNELA.Brain.runAgent({
        key, model, mode: S.mode,
        history: S.hist, memory: S.memory, summary: S.summary,
        signal: S.abort.signal, toolCtx,
        onStatus: (st, lbl) => setCore(st, lbl),
        onLatency: ms => { $("tLat").textContent = `${ms} ms`; },
        onFallback: fb => logTool("router", `Auto-fallback -> ${fb}`),
        onDelta: fullText => { live.textContent = fullText; $("feed").scrollTop = $("feed").scrollHeight; }
      });

      if (res.thought) {
        const dt = document.createElement("details"); dt.className = "thought";
        const sm = document.createElement("summary"); sm.textContent = "REASONING TRACE";
        const tb = document.createElement("div"); tb.style.whiteSpace = "pre-wrap"; tb.style.marginTop = "4px"; tb.textContent = res.thought;
        dt.append(sm, tb); rCard.th.appendChild(dt);
      }
      renderFmt(rCard.bd, res.text);
      if (res.srcs.length) {
        const sb = document.createElement("div"); sb.className = "srcs";
        res.srcs.forEach(s => {
          const a = document.createElement("a"); a.className = "src";
          a.href = s.uri; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = s.title;
          sb.appendChild(a);
        });
        rCard.sr.appendChild(sb);
      }

      $("linkBadge").textContent = "ONLINE"; $("linkBadge").style.color = "var(--ok)";
      beep(880, .07, "triangle"); setCore("idle", "VENNELA ONLINE"); speak(res.text);
    } catch (err) {
      if (S.hist.length > snap) S.hist.length = snap;
      if (err.name === "AbortError") {
        live.textContent = "[Aborted]"; setCore("idle", "ABORTED");
      } else {
        rCard.c.remove();
        sysMsg(`UPLINK ERROR: ${err.message}`);
        $("linkBadge").textContent = "ERROR"; $("linkBadge").style.color = "var(--err)";
        beep(180, .2, "sawtooth", .07); setCore("error", "UPLINK FAULT");
      }
    } finally {
      S.busy = false; S.abort = null;
      $("sendBtn").textContent = "SEND"; $("sendBtn").classList.remove("danger"); $("sendBtn").classList.add("active");
      tick();
    }
  }

  // Optical Input (Image Upload + Camera)
  const setAtt = (mime, data, url, lbl) => { S.img = { mime, data, url }; $("attLbl").textContent = `OPTICAL: ${lbl}`; $("attBar").style.display = "flex"; };
  const clearAtt = () => { S.img = null; $("attBar").style.display = "none"; $("imgInp").value = ""; };
  $("imgBtn").onclick = () => $("imgInp").click();
  $("rmAtt").onclick = clearAtt;
  $("imgInp").onchange = () => {
    const f = $("imgInp").files?.[0]; if (!f) return;
    if (!f.type.startsWith("image/")) return sysMsg("Select a valid image.");
    if (f.size > MAX_IMG) return sysMsg("Image exceeds 8 MB limit.");
    const r = new FileReader(); r.onload = () => setAtt(f.type, String(r.result).split(",")[1], String(r.result), f.name); r.readAsDataURL(f);
  };

  const closeCam = () => { S.cam?.getTracks().forEach(t => t.stop()); S.cam = null; $("camVid").srcObject = null; $("camMod").classList.remove("open"); };
  $("camBtn").onclick = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return sysMsg("Camera requires localhost preview.");
    try { S.cam = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } } }); $("camVid").srcObject = S.cam; $("camMod").classList.add("open"); }
    catch (e) { sysMsg(`Camera denied: ${e.message}`); }
  };
  $("camCls").onclick = closeCam;
  $("camCap").onclick = () => {
    const cv = document.createElement("canvas");
    cv.width = $("camVid").videoWidth || 640; cv.height = $("camVid").videoHeight || 480;
    cv.getContext("2d").drawImage($("camVid"), 0, 0, cv.width, cv.height);
    const u = cv.toDataURL("image/jpeg", .85);
    setAtt("image/jpeg", u.split(",")[1], u, "Camera Frame"); closeCam(); beep(1040, .07);
  };

  // Voice Input & Wake Word
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  function listen(wakeLoop = false) {
    if (!SR) return sysMsg("Speech recognition requires Chrome or Edge.");
    try { S.rec?.abort(); } catch {}
    const r = new SR(); r.lang = "en-US"; r.interimResults = false; r.continuous = false;
    r.onstart = () => { if (!wakeLoop) setCore("listening", "LISTENING..."); $("micBtn").classList.add("active"); };
    r.onresult = e => {
      const t = e.results?.[0]?.[0]?.transcript?.trim() || ""; if (!t) return;
      if (wakeLoop) {
        if (t.toLowerCase().includes("vennela")) {
          beep(920, .07);
          transmit(t.replace(/vennela[,\s]*/i, "").trim() || "Hey Vennela, quick check-in!");
        }
      } else { $("prompt").value = t; transmit(t); }
    };
    r.onerror = e => { if (e.error !== "no-speech" && !wakeLoop) sysMsg(`Mic error: ${e.error}`); };
    r.onend = () => {
      $("micBtn").classList.remove("active");
      if (S.core === "listening") setCore("idle", "VENNELA ONLINE");
      if (S.wake && !S.busy && !speechSynthesis.speaking) {
        setTimeout(() => S.wake && !S.busy && !speechSynthesis.speaking && listen(true), 450);
      }
    };
    S.rec = r; try { r.start(); } catch {}
  }

  // Controls & Boot
  $("sendBtn").onclick = () => transmit();
  $("prompt").onkeydown = e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); transmit(); } };
  $("micBtn").onclick = () => { speechSynthesis?.cancel(); listen(false); };
  $("muteBtn").onclick = () => { speechSynthesis?.cancel(); setCore("idle", "VENNELA ONLINE"); };
  $("moodBadge").onclick = () => {
    const next = MOODS[(MOODS.indexOf(window.VENNELA.Persona.mood) + 1) % MOODS.length];
    window.VENNELA.Persona.setMood(next); setMoodUI(next); beep(740, .05);
  };
  $("modeBtn").onclick = () => {
    S.mode = S.mode === "agent" ? "search" : "agent";
    $("modeBtn").textContent = S.mode === "agent" ? "AGENT TOOLS" : "WEB UPLINK";
    $("modeHint").textContent = S.mode === "agent" ? "MEMORY • TASKS • MATH • NOTES • TIMERS" : "LIVE GOOGLE SEARCH GROUNDING";
    beep(540, .06);
  };
  $("ttsBtn").onclick = () => { S.tts = !S.tts; $("ttsBtn").classList.toggle("active", S.tts); $("ttsBtn").textContent = `VOICE: ${S.tts ? "ON" : "OFF"}`; if (!S.tts) speechSynthesis?.cancel(); };
  $("sfxBtn").onclick = () => { S.sfx = !S.sfx; $("sfxBtn").classList.toggle("active", S.sfx); $("sfxBtn").textContent = `SFX: ${S.sfx ? "ON" : "OFF"}`; };
  $("wakeBtn").onclick = () => {
    S.wake = !S.wake; $("wakeBtn").classList.toggle("active", S.wake); $("wakeBtn").textContent = `WAKE: ${S.wake ? "ON" : "OFF"}`;
    if (S.wake) { sysMsg("Wake monitor active. Say 'Vennela' + your command."); listen(true); }
    else { try { S.rec?.abort(); } catch {} }
  };
  $("clrBtn").onclick = () => { S.hist = []; S.summary = ""; $("feed").textContent = ""; sysMsg("Chat cleared (memory, tasks & notes intact)."); tick(); };
  $("expBtn").onclick = () => {
    const u = URL.createObjectURL(new Blob([JSON.stringify({ memory: S.memory, tasks: S.tasks, notes: S.notes, summary: S.summary, history: S.hist }, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = u; a.download = `vennela-${Date.now()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
  };

  setMoodUI(window.VENNELA.Persona.mood);
  const boot = makeCard("vennela");
  renderFmt(boot.bd, "Hey Naveen—Vennela is online and right here with you.\n\nTry:\n• \"Explain quantum tunneling from scratch like an overnight study sprint.\"\n• \"Build a neon space shooter game I can play right now.\"\n• \"Add 'Finish Physics chapter' to my tasks.\"\n• \"Switch to focus mood and start a 25 minute timer.\"");
})();

      