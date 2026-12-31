(() => {
  "use strict";

  const STORAGE_KEY = "gradebook:v1";

  // Each grade is [letter, grade points, minimum % of total marks].
  const PRESETS = {
    in10: {
      max: 10,
      pct: "aicte",
      grades: [
        ["O", 10, 90], ["A+", 9, 80], ["A", 8, 70], ["B+", 7, 60], ["B", 6, 50], ["C", 5, 45], ["P", 4, 40], ["F", 0, 0],
      ],
    },
    in10b: {
      max: 10,
      pct: "x10",
      grades: [
        ["AA", 10, 90], ["AB", 9, 80], ["BB", 8, 70], ["BC", 7, 60], ["CC", 6, 50], ["CD", 5, 45], ["DD", 4, 40], ["FF", 0, 0],
      ],
    },
    us4: {
      max: 4,
      pct: "none",
      grades: [
        ["A+", 4, 97], ["A", 4, 93], ["A-", 3.7, 90], ["B+", 3.3, 87], ["B", 3, 83], ["B-", 2.7, 80], ["C+", 2.3, 77],
        ["C", 2, 73], ["C-", 1.7, 70], ["D+", 1.3, 67], ["D", 1, 60], ["F", 0, 0],
      ],
    },
  };

  const uid = () => Math.random().toString(36).slice(2, 9);
  const $ = (sel, root = document) => root.querySelector(sel);
  const num = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  };
  const fmt = (n, d = 2) => (Number.isFinite(n) ? n.toFixed(d) : "—");

  function course(name = "", credits = "", grade = "") {
    return { id: uid(), name, credits, grade };
  }
  function semester(n, mode = "courses") {
    return {
      id: uid(),
      name: `Semester ${n}`,
      mode,
      collapsed: false,
      courses: mode === "courses" ? [course(), course(), course()] : [],
      qSgpa: "",
      qCr: "",
    };
  }
  function subject(maxes = { ca: "30", mid: "20", end: "50" }, target = "A") {
    return {
      id: uid(), name: "", target, combined: false,
      max: { ...maxes },
      got: { ca: "", mid: "", camid: "", end: "" },
    };
  }
  // Scales saved before mark cut-offs existed have no `min`, so work one out.
  function fallbackMin(letter, points, max) {
    for (const p of Object.values(PRESETS)) {
      const hit = p.max === max && p.grades.find(([l, v]) => l === letter && v === points);
      if (hit) return hit[2];
    }
    return points > 0 ? Math.max(0, Math.round((points / max) * 100 - 10)) : 0;
  }
  function defaultState() {
    const p = PRESETS.in10;
    return {
      scaleId: "in10",
      max: p.max,
      pct: p.pct,
      grades: p.grades.map(([l, v, min]) => ({ l, p: v, min })),
      semesters: [semester(1)],
      subjects: [subject()],
      target: { cgpa: "8.5", sems: "4", credits: "22" },
    };
  }

  function sanitize(s) {
    const d = defaultState();
    if (!s || typeof s !== "object") return d;
    const max = num(s.max) > 0 ? num(s.max) : d.max;
    const out = {
      scaleId: typeof s.scaleId === "string" ? s.scaleId : d.scaleId,
      max,
      pct: ["aicte", "cbse", "x10", "none"].includes(s.pct) ? s.pct : d.pct,
      grades: Array.isArray(s.grades)
        ? s.grades.slice(0, 40).map((g) => {
            const l = String(g.l ?? "").slice(0, 8), p = num(g.p);
            return { l, p, min: g.min === undefined ? fallbackMin(l, p, max) : num(g.min) };
          })
        : d.grades,
      semesters: Array.isArray(s.semesters)
        ? s.semesters.slice(0, 30).map((m, i) => ({
            id: uid(),
            name: String(m.name ?? `Semester ${i + 1}`).slice(0, 60),
            mode: m.mode === "quick" ? "quick" : "courses",
            collapsed: !!m.collapsed,
            courses: Array.isArray(m.courses)
              ? m.courses.slice(0, 40).map((c) =>
                  course(String(c.name ?? "").slice(0, 80), String(c.credits ?? ""), String(c.grade ?? ""))
                )
              : [],
            qSgpa: String(m.qSgpa ?? ""),
            qCr: String(m.qCr ?? ""),
          }))
        : d.semesters,
      subjects: Array.isArray(s.subjects)
        ? s.subjects.slice(0, 30).map((x) => ({
            id: uid(),
            name: String(x.name ?? "").slice(0, 80),
            target: String(x.target ?? ""),
            combined: !!x.combined,
            max: { ca: String(x.max?.ca ?? "30"), mid: String(x.max?.mid ?? "20"), end: String(x.max?.end ?? "50") },
            got: {
              ca: String(x.got?.ca ?? ""), mid: String(x.got?.mid ?? ""),
              camid: String(x.got?.camid ?? ""), end: String(x.got?.end ?? ""),
            },
          }))
        : d.subjects,
      target: {
        cgpa: String(s.target?.cgpa ?? d.target.cgpa),
        sems: String(s.target?.sems ?? d.target.sems),
        credits: String(s.target?.credits ?? d.target.credits),
      },
    };
    return out;
  }

  let state = load();

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? sanitize(JSON.parse(raw)) : defaultState();
    } catch {
      return defaultState();
    }
  }
  let saveTimer;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {}
    }, 150);
  }

  function saveNow() {
    clearTimeout(saveTimer);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
  }
  window.addEventListener("pagehide", saveNow);
  document.addEventListener("visibilitychange", () => { if (document.hidden) saveNow(); });

  // ---------- Calculations ----------
  function gradePoint(letter) {
    if (letter === "") return null;
    const g = state.grades.find((g) => g.l === letter);
    return g ? g.p : null;
  }
  function semTotals(sem) {
    if (sem.mode === "quick") {
      const cr = num(sem.qCr);
      const sg = Math.min(num(sem.qSgpa), state.max);
      return { credits: cr, points: cr * sg, sgpa: cr > 0 ? sg : NaN };
    }
    let credits = 0, points = 0;
    for (const c of sem.courses) {
      const gp = gradePoint(c.grade);
      const cr = num(c.credits);
      if (gp === null || cr <= 0) continue;
      credits += cr;
      points += cr * gp;
    }
    return { credits, points, sgpa: credits > 0 ? points / credits : NaN };
  }
  function overall() {
    let credits = 0, points = 0;
    const series = [];
    for (const s of state.semesters) {
      const t = semTotals(s);
      if (t.credits > 0) {
        credits += t.credits;
        points += t.points;
        series.push({ name: s.name, sgpa: t.sgpa, cgpa: points / credits });
      }
    }
    return { credits, points, cgpa: credits > 0 ? points / credits : NaN, series };
  }
  function toPercent(cgpa) {
    if (!Number.isFinite(cgpa)) return NaN;
    const scaled = (cgpa / state.max) * 10; // normalize to 10-point
    switch (state.pct) {
      case "aicte": return Math.max(0, (scaled - 0.75) * 10);
      case "cbse": return scaled * 9.5;
      case "x10": return scaled * 10;
      default: return NaN;
    }
  }

  // ---------- Scale UI ----------
  function chipValues(el, g) {
    el.children[1].textContent = fmt(g.p, g.p % 1 ? 1 : 0);
    el.children[2].textContent = g.min > 0 ? `${+g.min.toFixed(2)}%+` : "";
  }
  function renderScale() {
    $("#scale-preset").value = state.scaleId;
    $("#pct-formula").value = state.pct;
    $("#scale-max").value = state.max;
    const chips = $("#grade-chips");
    chips.innerHTML = "";
    for (const g of state.grades) {
      const el = document.createElement("span");
      el.className = "chip";
      el.innerHTML = `<b></b><span></span><small></small>`;
      el.firstChild.textContent = g.l || "?";
      chipValues(el, g);
      chips.appendChild(el);
    }
    const rows = $("#scale-rows");
    rows.innerHTML = "";
    state.grades.forEach((g, i) => {
      const row = document.createElement("div");
      row.className = "scale-row";
      const l = Object.assign(document.createElement("input"), { value: g.l, maxLength: 8, ariaLabel: "Grade letter" });
      const p = Object.assign(document.createElement("input"), { type: "number", step: "0.1", min: "0", value: g.p, ariaLabel: "Grade points" });
      const min = Object.assign(document.createElement("input"), { type: "number", step: "0.5", min: "0", max: "100", value: g.min, ariaLabel: "Minimum percentage" });
      const rm = Object.assign(document.createElement("button"), { type: "button", className: "icon", textContent: "✕", title: "Remove grade" });
      l.addEventListener("change", () => {
        const old = g.l;
        g.l = l.value.trim();
        // keep existing course selections pointing at the renamed grade
        for (const s of state.semesters) for (const c of s.courses) if (c.grade === old) c.grade = g.l;
        for (const x of state.subjects) if (x.target === old) x.target = g.l;
        markCustom();
      });
      p.addEventListener("input", () => { g.p = num(p.value); markCustom(false); });
      min.addEventListener("input", () => { g.min = num(min.value); markCustom(false); });
      rm.addEventListener("click", () => { state.grades.splice(i, 1); markCustom(); });
      row.append(l, p, min, rm);
      rows.appendChild(row);
    });
  }
  function markCustom(full = true) {
    state.scaleId = "custom";
    $("#scale-preset").value = "custom";
    if (full) { renderScale(); renderSemesters(); }
    else {
      // update chips only, keep focus in editor
      const chips = $("#grade-chips").children;
      state.grades.forEach((g, i) => { if (chips[i]) chipValues(chips[i], g); });
      refreshGradeSelects();
    }
    recompute();
  }

  $("#scale-preset").addEventListener("change", (e) => {
    const id = e.target.value;
    if (id === "custom") {
      state.scaleId = "custom";
      toggleEditor(true);
    } else {
      const p = PRESETS[id];
      state.scaleId = id;
      state.max = p.max;
      state.pct = p.pct;
      state.grades = p.grades.map(([l, v, min]) => ({ l, p: v, min }));
      if (num(state.target.cgpa) > state.max) state.target.cgpa = String(+(state.max * 0.85).toFixed(2));
    }
    renderScale();
    renderSemesters();
    recompute();
  });
  $("#pct-formula").addEventListener("change", (e) => { state.pct = e.target.value; recompute(); });
  $("#scale-max").addEventListener("input", (e) => {
    const v = num(e.target.value);
    if (v > 0) { state.max = v; state.scaleId = "custom"; $("#scale-preset").value = "custom"; recompute(); }
  });
  $("#add-grade").addEventListener("click", () => { state.grades.push({ l: "", p: 0, min: 0 }); markCustom(); });
  function toggleEditor(force) {
    const ed = $("#scale-editor");
    const open = force ?? ed.hidden;
    ed.hidden = !open;
    $("#scale-toggle").setAttribute("aria-expanded", String(open));
    $("#scale-toggle").textContent = open ? "Done" : "Edit grades";
  }
  $("#scale-toggle").addEventListener("click", () => toggleEditor());

  // ---------- Marks planner ----------
  const PARTS = { ca: "CA", mid: "Mid term", camid: "CA + Mid term", end: "End term" };
  const EPS = 1e-9;
  const mk = (n) => String(+n.toFixed(2));
  // Round up to the next half mark, so meeting the shown number always meets the target.
  const upHalf = (n) => Math.ceil(n * 2 - EPS) / 2;
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const list = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);

  function rankedGrades() {
    return state.grades.filter((g) => g.l).sort((a, b) => b.min - a.min || b.p - a.p);
  }
  function gradeForPercent(pct) {
    return rankedGrades().find((g) => pct + EPS >= g.min) || null;
  }
  function partsOf(sub) {
    const max = { ...sub.max, camid: num(sub.max.ca) + num(sub.max.mid) };
    return (sub.combined ? ["camid", "end"] : ["ca", "mid", "end"])
      .map((key) => ({
        key, label: PARTS[key], max: num(max[key]),
        got: sub.got[key].trim() === "" ? null : num(sub.got[key]),
      }))
      .filter((p) => p.max > 0); // a part worth 0 marks isn't used by this subject
  }
  // Split the marks still needed so every remaining exam asks for the same percentage.
  function evenSplit(open, need) {
    let left = need, room = open.reduce((t, p) => t + p.max, 0);
    return open.map((p) => {
      const v = Math.min(p.max, upHalf(Math.max(0, (left * p.max) / room)));
      left -= v;
      room -= p.max;
      return v;
    });
  }

  function subjectResult(sub) {
    const parts = partsOf(sub);
    const bad = parts.find((p) => p.got !== null && (p.got < 0 || p.got > p.max));
    const note = (cls, html) => ({ html: `<div class="verdict ${cls}"><p>${html}</p></div>` });
    if (!parts.length) return note("", "Enter the maximum marks for at least one part.");
    if (bad) return note("bad", `${bad.label} marks must be between 0 and ${mk(bad.max)}.`);

    const total = parts.reduce((t, p) => t + p.max, 0);
    const done = parts.filter((p) => p.got !== null);
    const open = parts.filter((p) => p.got === null);
    const got = done.reduce((t, p) => t + p.got, 0);
    const room = open.reduce((t, p) => t + p.max, 0);
    const grades = rankedGrades();
    const target = grades.find((g) => g.l === sub.target);
    if (!target) return note("", "Add grades to your grading scale to see a plan.");
    const needFor = (g) => (g.min / 100) * total - got;
    const name = (g) => (g ? esc(g.l) : "—");
    const t = name(target);

    // Everything entered: this is the final grade.
    if (!open.length) {
      const g = gradeForPercent((got / total) * 100);
      const hit = needFor(target) <= EPS;
      const next = grades.filter((x) => needFor(x) > EPS).pop();
      return {
        html: `<div class="verdict ${hit ? "ok" : "warn"}"><div class="big">${name(g)}<small>${mk(got)} / ${mk(total)} marks${g ? ` · ${mk(g.p)} grade points` : ""}</small></div>
          <p>${hit ? `Target ${t} achieved.` : `${mk(upHalf(needFor(target)))} marks short of your target ${t}.`}${next && next !== target ? ` ${mk(upHalf(needFor(next)))} more would have made ${name(next)}.` : ""}</p></div>`,
      };
    }

    const need = needFor(target);
    const rest = list(open.map((p) => p.label));
    const soFar = done.length ? `You have ${mk(got)} / ${mk(total - room)} so far. ` : "";
    let html;
    if (need <= EPS) {
      html = `<div class="verdict ok"><div class="big">Secured</div><p>${soFar}That already reaches ${t}, whatever you score in ${rest}.</p></div>`;
    } else if (need > room + EPS) {
      const best = gradeForPercent(((got + room) / total) * 100);
      html = `<div class="verdict bad"><div class="big">Out of reach</div><p>${soFar}${t} needs ${mk(upHalf(need))} more marks, but only ${mk(room)} are left. The best grade still possible is <b>${name(best)}</b>.</p></div>`;
    } else {
      const split = evenSplit(open, need);
      const pct = (need / room) * 100;
      const figures = open.map((p, i) => `<div class="need"><span>${p.label}</span><div class="big">${mk(split[i])}<small>/ ${mk(p.max)}</small></div></div>`).join("");
      const text = open.length === 1
        ? `Score at least ${mk(split[0])} in ${rest} to get ${t}.`
        : `${t} needs ${mk(upHalf(need))} more marks across ${rest}. This is an even split, about ${Math.ceil(pct - EPS)}% in each.`;
      html = `<div class="verdict ${pct > 90 ? "warn" : "ok"}"><div class="needs">${figures}</div><p>${soFar}${text}</p><div class="meter"><span style="width:${pct}%"></span></div></div>`;
    }

    let tables = "";
    if (open.length === 2 && need > EPS && need <= room + EPS) {
      const [a, b] = open;
      const floor = upHalf(need - b.max);
      const marks = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4].map((f) => Math.round(a.max * f * 2) / 2);
      if (floor > 0 && floor <= a.max) marks.push(floor);
      const rows = [...new Set(marks)].sort((x, y) => y - x).map((v) => {
        const r = need - v;
        const cell = r <= EPS ? "Any score" : r > b.max + EPS ? "Not possible" : `${mk(upHalf(r))} / ${mk(b.max)}`;
        return `<tr class="${r > b.max + EPS ? "no" : ""}"><td>${mk(v)} / ${mk(a.max)}</td><td>${cell}</td></tr>`;
      }).join("");
      tables += `<div><h3>Ways to reach ${t}</h3><table><thead><tr><th>If ${a.label} is</th><th>${b.label} needs</th></tr></thead><tbody>${rows}</tbody></table>${floor > 0 ? `<p class="hint">Below ${mk(floor)} in ${a.label}, ${t} is no longer possible.</p>` : ""}</div>`;
    }
    const ladder = grades.filter((g) => g.min > 0).map((g) => {
      const n = needFor(g);
      const cell = n <= EPS ? "Secured" : n > room + EPS ? "Not possible" : `${mk(upHalf(n))} / ${mk(room)}`;
      return `<tr class="${n > room + EPS ? "no" : ""}${g === target ? " target" : ""}"><td>${name(g)}</td><td>${mk((g.min / 100) * total)}</td><td>${cell}</td></tr>`;
    }).join("");
    tables += `<div><h3>Every grade from here</h3><table><thead><tr><th>Grade</th><th>Total</th><th>${open.map((p) => p.label).join(" + ")} needs</th></tr></thead><tbody>${ladder}</tbody></table></div>`;
    return { html, tables };
  }

  function subjectCard(sub) {
    const node = $("#tpl-subject").content.firstElementChild.cloneNode(true);
    const name = $(".sub-name", node), target = $(".sub-target", node), combined = $(".sub-combined", node);
    name.value = sub.name;
    name.addEventListener("input", () => { sub.name = name.value; save(); });
    target.addEventListener("change", () => { sub.target = target.value; update(); save(); });
    combined.checked = sub.combined;
    combined.addEventListener("change", () => {
      if (combined.checked && sub.got.ca.trim() && sub.got.mid.trim()) sub.got.camid = mk(num(sub.got.ca) + num(sub.got.mid));
      sub.combined = combined.checked;
      update();
      save();
    });
    node.querySelectorAll("[data-got], [data-max]").forEach((input) => {
      const kind = input.dataset.got ? "got" : "max";
      const key = input.dataset[kind];
      input.addEventListener("input", () => { sub[kind][key] = input.value; update(); save(); });
    });
    $(".remove", node).addEventListener("click", () => {
      if (!confirm(`Remove "${sub.name || "this subject"}"?`)) return;
      state.subjects = state.subjects.filter((x) => x !== sub);
      renderSubjects();
      save();
    });

    let optionKey = null;
    function update() {
      const grades = rankedGrades().filter((g) => g.min > 0);
      const key = JSON.stringify(grades.map((g) => [g.l, g.min]));
      if (key !== optionKey) {
        optionKey = key;
        target.replaceChildren(...grades.map((g) => new Option(`${g.l} · ${mk(g.min)}%+`, g.l)));
      }
      if (!grades.some((g) => g.l === sub.target)) sub.target = (grades[2] || grades[0])?.l ?? "";
      target.value = sub.target;
      node.querySelectorAll("[data-part]").forEach((row) => {
        row.hidden = row.dataset.part !== "end" && (row.dataset.part === "camid") !== sub.combined;
      });
      node.querySelectorAll("[data-got], [data-max]").forEach((input) => {
        const kind = input.dataset.got ? "got" : "max";
        if (document.activeElement !== input) input.value = sub[kind][input.dataset[kind]];
      });
      $(".sub-camid-max", node).textContent = mk(num(sub.max.ca) + num(sub.max.mid));
      const parts = partsOf(sub);
      $(".sub-total", node).textContent = `${mk(parts.reduce((t, p) => t + (p.got ?? 0), 0))} / ${mk(parts.reduce((t, p) => t + p.max, 0))}`;
      const r = subjectResult(sub);
      $(".sub-result", node).innerHTML = r.html;
      $(".sub-tables", node).innerHTML = r.tables || "";
    }
    node._upd = update;
    update();
    return node;
  }
  function renderSubjects() {
    $("#subjects").replaceChildren(...state.subjects.map(subjectCard));
    $("#sub-empty").hidden = state.subjects.length > 0;
  }
  $("#add-subject").addEventListener("click", () => {
    const last = state.subjects[state.subjects.length - 1];
    state.subjects.push(last ? subject(last.max, last.target) : subject());
    renderSubjects();
    save();
    const node = $("#subjects").lastElementChild;
    node.scrollIntoView({ behavior: "smooth", block: "center" });
    $(".sub-name", node).focus({ preventScroll: true });
  });

  // ---------- Semesters UI ----------
  const tpl = $("#tpl-sem");

  function gradeOptions(select, current) {
    select.innerHTML = "";
    select.appendChild(new Option("—", ""));
    for (const g of state.grades) {
      if (!g.l) continue;
      select.appendChild(new Option(`${g.l} · ${fmt(g.p, g.p % 1 ? 1 : 0)}`, g.l));
    }
    select.value = state.grades.some((g) => g.l === current) ? current : "";
  }
  function refreshGradeSelects() {
    document.querySelectorAll("select.c-grade").forEach((sel) => {
      const v = sel.value;
      gradeOptions(sel, v);
    });
  }

  function courseRow(sem, c) {
    const row = document.createElement("div");
    row.className = "course";
    const name = Object.assign(document.createElement("input"), { className: "c-name", placeholder: "Course name or code", value: c.name, maxLength: 80 });
    name.setAttribute("aria-label", "Course name");
    const cr = Object.assign(document.createElement("input"), { className: "c-cr", type: "number", min: "0", step: "0.5", placeholder: "Cr", value: c.credits });
    cr.setAttribute("aria-label", "Credits");
    const gr = Object.assign(document.createElement("select"), { className: "c-grade" });
    gr.setAttribute("aria-label", "Grade");
    gradeOptions(gr, c.grade);
    const pts = Object.assign(document.createElement("span"), { className: "pts" });
    const rm = Object.assign(document.createElement("button"), { type: "button", className: "icon", textContent: "✕", title: "Remove course" });
    rm.setAttribute("aria-label", "Remove course");

    const updPts = () => {
      const gp = gradePoint(c.grade);
      const n = num(c.credits);
      pts.textContent = gp !== null && n > 0 ? fmt(gp * n, (gp * n) % 1 ? 1 : 0) : "—";
    };
    updPts();
    name.addEventListener("input", () => { c.name = name.value; save(); });
    cr.addEventListener("input", () => { c.credits = cr.value; updPts(); recompute(); });
    gr.addEventListener("change", () => { c.grade = gr.value; updPts(); recompute(); });
    rm.addEventListener("click", () => {
      sem.courses = sem.courses.filter((x) => x !== c);
      row.remove();
      recompute();
    });
    row._upd = updPts;
    row.append(name, cr, gr, pts, rm);
    return row;
  }

  function renderSemesters() {
    const host = $("#semesters");
    host.innerHTML = "";
    state.semesters.forEach((sem) => {
      const node = tpl.content.firstElementChild.cloneNode(true);
      node.dataset.id = sem.id;
      node.classList.toggle("collapsed", sem.collapsed);
      const nameInput = $(".sem-name", node);
      nameInput.value = sem.name;
      nameInput.addEventListener("input", () => { sem.name = nameInput.value; recompute(); });

      $(".collapse", node).addEventListener("click", () => {
        sem.collapsed = !sem.collapsed;
        node.classList.toggle("collapsed", sem.collapsed);
        save();
      });
      $(".remove", node).addEventListener("click", () => {
        if (!confirm(`Remove "${sem.name}"?`)) return;
        state.semesters = state.semesters.filter((s) => s !== sem);
        renderSemesters();
        recompute();
      });

      if (sem.mode === "quick") {
        $(".sem-body", node).hidden = true;
        const q = $(".sem-quick", node);
        q.hidden = false;
        const qs = $(".q-sgpa", q), qc = $(".q-cr", q);
        qs.max = state.max;
        qs.value = sem.qSgpa;
        qc.value = sem.qCr;
        qs.addEventListener("input", () => { sem.qSgpa = qs.value; recompute(); });
        qc.addEventListener("input", () => { sem.qCr = qc.value; recompute(); });
      } else {
        const list = $(".courses", node);
        sem.courses.forEach((c) => list.appendChild(courseRow(sem, c)));
        $(".add-course", node).addEventListener("click", () => {
          const c = course();
          sem.courses.push(c);
          const r = courseRow(sem, c);
          list.appendChild(r);
          $(".c-name", r).focus();
          save();
        });
      }
      host.appendChild(node);
    });
    $("#sem-empty").hidden = state.semesters.length > 0;
  }

  $("#add-sem").addEventListener("click", () => {
    state.semesters.push(semester(state.semesters.length + 1));
    renderSemesters();
    recompute();
    const last = $("#semesters").lastElementChild;
    last?.classList.add("new");
    last?.scrollIntoView({ behavior: "smooth", block: "center" });
    $(".c-name", last)?.focus({ preventScroll: true });
  });
  $("#add-prev").addEventListener("click", () => {
    state.semesters.push(semester(state.semesters.length + 1, "quick"));
    renderSemesters();
    recompute();
    const last = $("#semesters").lastElementChild;
    last?.classList.add("new");
    last?.scrollIntoView({ behavior: "smooth", block: "center" });
    $(".q-sgpa", last)?.focus({ preventScroll: true });
  });

  // ---------- Chart ----------
  function renderChart(series) {
    const host = $("#chart");
    const W = 560, H = 260, P = { l: 36, r: 14, t: 22, b: 34 };
    const iw = W - P.l - P.r, ih = H - P.t - P.b;
    const max = state.max;
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const el = (tag, attrs = {}, parent = svg) => {
      const e = document.createElementNS(ns, tag);
      for (const k in attrs) e.setAttribute(k, attrs[k]);
      parent.appendChild(e);
      return e;
    };
    const y = (v) => P.t + ih - (Math.max(0, Math.min(v, max)) / max) * ih;

    const grid = el("g", { class: "grid" });
    const axis = el("g", { class: "axis" });
    const ticks = 5;
    for (let i = 0; i <= ticks; i++) {
      const v = (max / ticks) * i;
      el("line", { x1: P.l, x2: W - P.r, y1: y(v), y2: y(v) }, grid);
      const t = el("text", { x: P.l - 8, y: y(v) + 4, "text-anchor": "end" }, axis);
      t.textContent = fmt(v, max % ticks ? 1 : 0);
    }

    if (series.length === 0) {
      const t = el("text", { x: W / 2, y: H / 2, "text-anchor": "middle", class: "empty-msg" });
      t.textContent = "Enter grades to see your trend";
      host.replaceChildren(svg);
      return;
    }

    const n = series.length;
    const step = iw / n;
    const x = (i) => P.l + step * i + step / 2;
    const bw = Math.min(46, step * 0.6);

    series.forEach((s, i) => {
      el("rect", { class: "bar", x: x(i) - bw / 2, y: y(s.sgpa), width: bw, height: P.t + ih - y(s.sgpa), rx: 4 });
      const lbl = el("text", { x: x(i), y: H - P.b + 18, "text-anchor": "middle" }, axis);
      const short = s.name.replace(/semester\s*/i, "S").trim() || `S${i + 1}`;
      lbl.textContent = n > 8 ? short.slice(0, 3) : short.slice(0, 12);
    });

    const path = (key) => series.map((s, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(s[key]).toFixed(1)}`).join(" ");
    if (n > 1) el("path", { class: "cgpa-line", d: path("cgpa") });
    el("path", { class: "sgpa-line", d: path("sgpa") });
    series.forEach((s, i) => {
      el("circle", { class: "dot", cx: x(i), cy: y(s.sgpa), r: 4.5 });
      if (n <= 10) {
        const t = el("text", { class: "val", x: x(i), y: y(s.sgpa) - 10, "text-anchor": "middle" });
        t.textContent = fmt(s.sgpa);
      }
      const title = el("title", {}, svg.lastChild);
      title.textContent = `${s.name}: SGPA ${fmt(s.sgpa)}, CGPA ${fmt(s.cgpa)}`;
    });
    host.replaceChildren(svg);
  }

  // ---------- Planner ----------
  const tIn = { cgpa: $("#t-target"), sems: $("#t-sems"), credits: $("#t-credits") };
  for (const k in tIn) {
    tIn[k].addEventListener("input", () => { state.target[k] = tIn[k].value; recompute(); });
  }
  function renderPlanner(o) {
    const v = $("#verdict");
    const target = num(state.target.cgpa);
    const sems = Math.max(0, Math.floor(num(state.target.sems)));
    const perSem = num(state.target.credits);
    tIn.cgpa.max = state.max;
    v.className = "verdict";

    if (target <= 0 || target > state.max) {
      v.innerHTML = `<p>Enter a target CGPA between 0 and ${fmt(state.max, 0)}.</p>`;
      return;
    }
    if (sems <= 0 || perSem <= 0) {
      if (o.credits > 0) {
        const ok = o.cgpa >= target;
        v.classList.add(ok ? "ok" : "bad");
        v.innerHTML = `<p>${ok ? "You're at or above your target." : `You're ${fmt(target - o.cgpa)} below your target, with no remaining semesters to make it up.`}</p>`;
      } else {
        v.innerHTML = `<p>Enter your remaining semesters and credits per semester.</p>`;
      }
      return;
    }
    const future = sems * perSem;
    const need = (target * (o.credits + future) - o.points) / future;
    const pct = Math.max(0, Math.min(100, (need / state.max) * 100));
    let cls, msg;
    if (need <= 0) {
      cls = "ok";
      msg = "You've already locked in this target — even minimum passing grades keep you there.";
    } else if (need > state.max) {
      cls = "bad";
      const best = (o.points + state.max * future) / (o.credits + future);
      msg = `Not reachable in ${sems} semester${sems > 1 ? "s" : ""}. Scoring a perfect ${fmt(state.max, 0)} every semester would take you to <b>${fmt(best)}</b>.`;
    } else if (need > state.max * 0.9) {
      cls = "warn";
      msg = `Possible but demanding — you need an average SGPA of ${fmt(need)} across the next ${sems} semester${sems > 1 ? "s" : ""} (${fmt(future, 0)} credits).`;
    } else {
      cls = "ok";
      msg = `Average an SGPA of ${fmt(need)} across the next ${sems} semester${sems > 1 ? "s" : ""} (${fmt(future, 0)} credits) to finish at ${fmt(target)}.`;
    }
    v.classList.add(cls);
    const shown = need <= 0 ? "0.00" : need > state.max ? "—" : fmt(need);
    v.innerHTML = `<div class="big">${shown}<small>required SGPA</small></div><p>${msg}</p><div class="meter"><span style="width:${pct}%"></span></div>`;
  }

  // ---------- Recompute ----------
  function recompute() {
    const o = overall();
    $("#cgpa").textContent = Number.isFinite(o.cgpa) ? fmt(o.cgpa) : "0.00";
    $("#cgpa-max").textContent = `/ ${fmt(state.max, state.max % 1 ? 1 : 0)}`;
    $("#total-credits").textContent = fmt(o.credits, o.credits % 1 ? 1 : 0);
    $("#total-sems").textContent = o.series.length;
    const p = toPercent(o.cgpa);
    $("#percentage").textContent = Number.isFinite(p) ? `${fmt(p, 1)}%` : "—";
    $("#pct-wrap").style.opacity = state.max === 10 ? "1" : "0.7";
    $("#score-fill").style.width = `${Number.isFinite(o.cgpa) ? (o.cgpa / state.max) * 100 : 0}%`;

    document.querySelectorAll("#semesters .sem").forEach((node) => {
      const sem = state.semesters.find((s) => s.id === node.dataset.id);
      if (!sem) return;
      const t = semTotals(sem);
      $(".sgpa", node).textContent = Number.isFinite(t.sgpa) ? fmt(t.sgpa) : "—";
      $(".cr", node).textContent = fmt(t.credits, t.credits % 1 ? 1 : 0);
      node.querySelectorAll(".course").forEach((r) => r._upd && r._upd());
    });

    for (const k in tIn) if (document.activeElement !== tIn[k]) tIn[k].value = state.target[k];
    document.querySelectorAll("#subjects .subject").forEach((node) => node._upd());
    renderChart(o.series);
    renderPlanner(o);
    save();
  }

  // ---------- Share / print / reset ----------
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove("show"), 2400);
  }
  function encode(obj) {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    let bin = "";
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function decode(str) {
    const b64 = str.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  function compact() {
    return {
      scaleId: state.scaleId, max: state.max, pct: state.pct, grades: state.grades, target: state.target,
      subjects: state.subjects.map(({ id, ...rest }) => rest),
      semesters: state.semesters.map((s) => ({
        name: s.name, mode: s.mode, qSgpa: s.qSgpa, qCr: s.qCr,
        courses: s.courses.map((c) => ({ name: c.name, credits: c.credits, grade: c.grade })),
      })),
    };
  }
  $("#btn-share").addEventListener("click", async () => {
    const url = `${location.origin}${location.pathname}#s=${encode(compact())}`;
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title: "My CGPA — Gradebook", url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast("Share link copied to clipboard");
    } catch {
      prompt("Copy this link:", url);
    }
  });
  $("#btn-print").addEventListener("click", () => window.print());
  $("#btn-reset").addEventListener("click", () => {
    if (!confirm("Clear all subjects and semesters, and reset the grading scale?")) return;
    state = defaultState();
    renderAll();
    toast("Reset complete");
  });

  function renderAll() {
    renderScale();
    renderSubjects();
    renderSemesters();
    recompute();
  }

  // Load shared link if present
  const m = location.hash.match(/^#s=([\w-]+)/);
  if (m) {
    try {
      state = sanitize(decode(m[1]));
      history.replaceState(null, "", location.pathname + location.search);
      setTimeout(() => toast("Loaded shared results"), 300);
    } catch {
      setTimeout(() => toast("That share link couldn't be read"), 300);
    }
  }

  renderAll();
})();
